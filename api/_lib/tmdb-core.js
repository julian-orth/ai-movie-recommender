// Shared TMDB proxy logic for the Vercel function (api/tmdb.js) and the
// local Express server (server/index.js).

const DEFAULT_BASE_URL = "https://api.themoviedb.org/3";

// Only the read endpoints this app needs; anything else is refused so the
// token can't be used for arbitrary TMDB calls.
const ALLOWED_PATH =
  /^\/(search\/movie|genre\/movie\/list|discover\/movie|trending\/movie\/(day|week)|movie\/(\d+|popular|now_playing|top_rated|upcoming)(\/[a-z_]+)?)$/;

const CACHE_OK = "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800";

export function isAllowedPath(path) {
  return typeof path === "string" && ALLOWED_PATH.test(path);
}

/**
 * TMDB accepts two kinds of credentials: the long "API Read Access Token"
 * (a JWT, sent as Bearer) and the short v3 "API Key" (sent as api_key).
 * Either one works here, whichever is configured.
 */
export function buildTmdbRequest(query, { token, baseUrl }) {
  const { path, ...params } = query;
  const url = new URL(`${(baseUrl || DEFAULT_BASE_URL).replace(/\/$/, "")}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (key === "api_key") continue;
    url.searchParams.set(key, Array.isArray(value) ? value[0] : String(value));
  }
  const headers = { accept: "application/json" };
  if (token.startsWith("eyJ")) headers.Authorization = `Bearer ${token}`;
  else url.searchParams.set("api_key", token);
  return { url: url.toString(), headers };
}

export async function tmdbRequest(query, { token, baseUrl, fetchImpl = fetch }) {
  const noStore = "no-store";
  if (!isAllowedPath(query.path)) {
    return { status: 400, body: { error: "Unsupported TMDB path" }, cacheControl: noStore };
  }
  if (!token) {
    return { status: 500, body: { error: "TMDB token configuration error" }, cacheControl: noStore };
  }

  const { url, headers } = buildTmdbRequest(query, { token, baseUrl });
  try {
    const response = await fetchImpl(url, { headers });
    const body = await response.json();
    if (!response.ok) {
      console.error("TMDB error:", response.status, body?.status_message);
    }
    return {
      status: response.status,
      body,
      cacheControl: response.ok ? CACHE_OK : noStore,
    };
  } catch (error) {
    console.error("TMDB request failed:", error);
    return { status: 502, body: { error: "TMDB request failed" }, cacheControl: noStore };
  }
}
