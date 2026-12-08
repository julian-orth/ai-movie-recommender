// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildPrompt,
  clampCount,
  freeModels,
  normalizeQuery,
  parseTitles,
  rankFreeModels,
  recommend,
  resetModelCache,
  sizeHint,
} from "./recommend-core.js";

const model = (id, extra = {}) => ({
  id,
  context_length: 128000,
  architecture: { output_modalities: ["text"] },
  ...extra,
});

const json = (body) => ({ json: async () => body });

/** fetch stub: model catalogue first, then one chat reply per call. */
function stubFetch(catalogue, replies) {
  const calls = [];
  const fetchImpl = vi.fn(async (url, init) => {
    if (String(url).endsWith("/models")) return json({ data: catalogue });
    calls.push(JSON.parse(init.body).model);
    return json(replies.shift());
  });
  return { fetchImpl, calls };
}

const answer = (content, id = "x") => ({
  model: id,
  choices: [{ message: { content } }],
});

beforeEach(() => resetModelCache());
afterEach(() => vi.unstubAllEnvs());

describe("rankFreeModels", () => {
  it("puts offered preferred models first, then bigger models, router last", () => {
    const ids = rankFreeModels(
      [
        model("liquid/lfm-3-1.7b:free"),
        model("acme/big-70b:free"),
        model("google/gemma-4-31b-it:free"),
        model("paid/model-405b"),
        model("img/only:free", { architecture: { output_modalities: ["image"] } }),
        model("tiny/ctx-9b:free", { context_length: 4096 }),
      ],
      ["gone/model:free", "google/gemma-4-31b-it:free"]
    );
    expect(ids).toEqual([
      "google/gemma-4-31b-it:free",
      "acme/big-70b:free",
      "liquid/lfm-3-1.7b:free",
      "openrouter/free",
    ]);
  });

  it("reads model sizes from ids", () => {
    expect(sizeHint("nvidia/nemotron-3-ultra-550b-a55b:free")).toBe(550);
    expect(sizeHint("liquid/lfm-3-1.7b:free")).toBe(1.7);
    expect(sizeHint("meta/muse-ember-1.1:free")).toBe(0);
  });
});

describe("freeModels", () => {
  it("falls back to the preferred list when the catalogue can't be read", async () => {
    const ids = await freeModels({
      fetchImpl: async () => {
        throw new Error("offline");
      },
    });
    expect(ids.at(-1)).toBe("openrouter/free");
    expect(ids.length).toBeGreaterThan(1);
  });

  it("uses OPENROUTER_MODELS as the preferred list", async () => {
    vi.stubEnv("OPENROUTER_MODELS", "acme/b:free, acme/a:free");
    const ids = await freeModels({
      fetchImpl: async () =>
        json({ data: [model("acme/a:free"), model("acme/b:free")] }),
    });
    expect(ids).toEqual(["acme/b:free", "acme/a:free", "openrouter/free"]);
  });
});

describe("parseTitles", () => {
  it("reads a bare array, a fenced one and one inside prose", () => {
    expect(parseTitles('["A", "B"]')).toEqual(["A", "B"]);
    expect(parseTitles('```json\n["A", " B "]\n```')).toEqual(["A", "B"]);
    expect(parseTitles('Sure! ["A"] Enjoy.')).toEqual(["A"]);
  });

  it("returns null for empty or unusable replies", () => {
    expect(parseTitles("")).toBeNull();
    expect(parseTitles(undefined)).toBeNull();
    expect(parseTitles("no list here")).toBeNull();
    expect(parseTitles("[1, 2]")).toBeNull();
  });
});

describe("query handling", () => {
  it("normalizes the search text and strips quotes", () => {
    expect(normalizeQuery('  Cozy  "Rainy" Sunday ')).toBe("cozy rainy sunday");
    expect(normalizeQuery("x")).toBeNull();
    expect(normalizeQuery(42)).toBeNull();
    expect(normalizeQuery("a".repeat(500))).toHaveLength(120);
  });

  it("clamps the requested count", () => {
    expect(clampCount("100")).toBe(12);
    expect(clampCount("0")).toBe(1);
    expect(clampCount(undefined)).toBe(8);
  });

  it("builds the prompt on the server", () => {
    expect(buildPrompt("heist", 5)).toContain('recommend 5 real, existing movies');
    expect(buildPrompt("heist", 5)).toContain('"heist"');
  });
});

describe("recommend", () => {
  const catalogue = [
    model("nvidia/nemotron-3-ultra-550b-a55b:free"),
    model("google/gemma-4-31b-it:free"),
    model("meta/muse-ember-1.1:free"),
  ];

  it("moves on when a model fails or answers with nothing usable", async () => {
    const { fetchImpl, calls } = stubFetch(catalogue, [
      { error: { code: 429, message: "gemma is temporarily rate-limited upstream" } },
      answer(""),
      answer('["Paddington 2", "Amélie", "Chef"]', "meta/muse-ember-1.1:free"),
    ]);
    const result = await recommend("cozy", 2, { apiKey: "k", fetchImpl });
    expect(result).toEqual({
      titles: ["Paddington 2", "Amélie"],
      model: "meta/muse-ember-1.1:free",
    });
    expect(calls).toHaveLength(3);
  });

  it("stops at once when the account's free quota is used up", async () => {
    const { fetchImpl, calls } = stubFetch(catalogue, [
      { error: { code: 429, message: "Rate limit exceeded: free-models-per-day" } },
    ]);
    await expect(
      recommend("cozy", 2, { apiKey: "k", fetchImpl })
    ).rejects.toMatchObject({ status: 429 });
    expect(calls).toHaveLength(1);
  });

  it("gives up after three attempts", async () => {
    const { fetchImpl, calls } = stubFetch(
      [...catalogue, model("acme/more-70b:free")],
      [answer(""), answer(""), answer(""), answer('["never asked"]')]
    );
    await expect(
      recommend("cozy", 2, { apiKey: "k", fetchImpl })
    ).rejects.toMatchObject({ status: 502 });
    expect(calls).toHaveLength(3);
  });

  it("refuses to run without an API key", async () => {
    await expect(recommend("cozy", 2, { apiKey: "" })).rejects.toMatchObject({
      status: 500,
    });
  });
});
