// Shared logic for the movie recommendation endpoint, used by the Vercel
// function (api/recommend.js) and the local Express server (server/index.js).
// Files under api/_lib are not deployed as functions of their own.
//
// Goal: keep working on OpenRouter's free tier without maintenance.
// - The free model list is read live from OpenRouter, so retired models drop
//   out and new ones are picked up automatically.
// - Several models are tried in turn until one returns a usable list.
// - The prompt is built here, so the endpoint can't be used as a general
//   purpose proxy for the API key, and identical requests can be cached.

const MODELS_URL = "https://openrouter.ai/api/v1/models";
const CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const MODEL_LIST_TTL_MS = 60 * 60 * 1000;
const MAX_ATTEMPTS = 3;
export const MAX_QUERY_LENGTH = 120;
export const MAX_COUNT = 12;

// Tried first when they are still offered for free; tested 2026-12-08.
// OPENROUTER_MODELS (comma-separated) replaces this list without a deploy.
export const PREFERRED_MODELS = [
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "google/gemma-4-31b-it:free",
  "meta/muse-ember-1.1:free",
];

/** Rough parameter count from an id like "gemma-4-31b" (31); 0 if none. */
export function sizeHint(id) {
  const sizes = [...id.matchAll(/(\d+(?:\.\d+)?)b\b/gi)].map((m) =>
    parseFloat(m[1])
  );
  return sizes.length ? Math.max(...sizes) : 0;
}

/**
 * Order the free text models from OpenRouter's catalogue: preferred ones
 * first, then the rest by size (tiny models tend to return nothing useful),
 * and OpenRouter's own random free router as the last resort.
 */
export function rankFreeModels(catalogue, preferred = PREFERRED_MODELS) {
  const free = catalogue.filter(
    (m) =>
      typeof m?.id === "string" &&
      m.id.endsWith(":free") &&
      (m.architecture?.output_modalities ?? ["text"]).includes("text") &&
      (m.context_length ?? 0) >= 16000
  );
  const offered = new Set(free.map((m) => m.id));
  const first = preferred.filter((id) => offered.has(id));
  const rest = free
    .map((m) => m.id)
    .filter((id) => !first.includes(id))
    .sort((a, b) => sizeHint(b) - sizeHint(a));
  return [...first, ...rest, "openrouter/free"];
}

let modelCache = { at: 0, ids: [] };

export async function freeModels({ fetchImpl = fetch, now = Date.now } = {}) {
  const configured = (process.env.OPENROUTER_MODELS || "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  const preferred = configured.length ? configured : PREFERRED_MODELS;

  if (modelCache.ids.length && now() - modelCache.at < MODEL_LIST_TTL_MS) {
    return modelCache.ids;
  }
  try {
    const response = await fetchImpl(MODELS_URL);
    const { data } = await response.json();
    const ids = rankFreeModels(Array.isArray(data) ? data : [], preferred);
    modelCache = { at: now(), ids };
    return ids;
  } catch {
    return modelCache.ids.length
      ? modelCache.ids
      : [...preferred, "openrouter/free"];
  }
}

export function resetModelCache() {
  modelCache = { at: 0, ids: [] };
}

/** Clean the user's search text; null when nothing usable is left. */
export function normalizeQuery(raw) {
  if (typeof raw !== "string") return null;
  const query = raw
    .replace(/["\\`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .slice(0, MAX_QUERY_LENGTH);
  return query.length >= 2 ? query : null;
}

export function clampCount(raw) {
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return 8;
  return Math.min(Math.max(n, 1), MAX_COUNT);
}

export function buildPrompt(query, count) {
  return `You must recommend ${count} real, existing movies that match the following keywords or sentence: "${query}". Even for vague descriptions, recommend actual popular movies from that genre or theme. Return them as a JSON array of strings in the format ["Title1", "Title2", "Title3"]. No further explanations.`;
}

/**
 * Models don't always return the bare array they were asked for: some wrap it
 * in a ```json fence or add a sentence around it. Take the first [...] block.
 * Returns null when no list of titles can be read.
 */
export function parseTitles(reply) {
  if (typeof reply !== "string") return null;
  const match = reply.match(/\[[\s\S]*\]/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    if (!Array.isArray(parsed)) return null;
    const titles = parsed
      .filter((t) => typeof t === "string")
      .map((t) => t.trim())
      .filter(Boolean);
    return titles.length ? titles : null;
  } catch {
    return null;
  }
}

export function isAccountQuotaError(error) {
  return (
    error?.code === 429 &&
    /free-models-per-(day|min)/i.test(String(error.message ?? ""))
  );
}

export class RecommendError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** Ask the free models in turn until one returns a list of titles. */
export async function recommend(query, count, { apiKey, fetchImpl = fetch }) {
  if (!apiKey) throw new RecommendError("API key configuration error", 500);

  const models = (await freeModels({ fetchImpl })).slice(0, MAX_ATTEMPTS);
  const prompt = buildPrompt(query, count);
  let lastError = "AI service error";

  for (const model of models) {
    let data;
    try {
      const response = await fetchImpl(CHAT_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          // Several free models reason before answering and would spend the
          // whole token budget on it; a list of titles needs no reasoning.
          reasoning: { enabled: false },
          max_tokens: 400,
          temperature: 0.7,
        }),
      });
      data = await response.json();
    } catch (error) {
      lastError = String(error);
      continue;
    }

    if (data?.error) {
      lastError = data.error.message || lastError;
      // The account's own free quota is used up (per minute or per day): all
      // models share it, so trying others only burns more. A 429 from one
      // busy upstream provider is different and worth the next model.
      if (isAccountQuotaError(data.error)) {
        throw new RecommendError(lastError, 429);
      }
      continue;
    }

    const titles = parseTitles(data?.choices?.[0]?.message?.content);
    if (titles) return { titles: titles.slice(0, count), model: data.model };
    lastError = `No usable answer from ${model}`;
  }

  throw new RecommendError(lastError, 502);
}
