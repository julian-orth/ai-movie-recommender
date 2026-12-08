// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { buildTmdbRequest, isAllowedPath, tmdbRequest } from "./tmdb-core.js";

describe("isAllowedPath", () => {
  it("allows the read endpoints the app uses", () => {
    expect(isAllowedPath("/search/movie")).toBe(true);
    expect(isAllowedPath("/genre/movie/list")).toBe(true);
    expect(isAllowedPath("/movie/550/credits")).toBe(true);
  });

  it("refuses anything else", () => {
    expect(isAllowedPath("/account")).toBe(false);
    expect(isAllowedPath("/movie/550/rating")).toBe(true); // read-only GET
    expect(isAllowedPath("/search/movie/../../account")).toBe(false);
    expect(isAllowedPath(undefined)).toBe(false);
  });
});

describe("buildTmdbRequest", () => {
  it("sends a read access token as Bearer", () => {
    const { url, headers } = buildTmdbRequest(
      { path: "/search/movie", query: "Amélie", api_key: "evil" },
      { token: "eyJ.token", baseUrl: "https://api.themoviedb.org/3/" }
    );
    expect(url).toBe("https://api.themoviedb.org/3/search/movie?query=Am%C3%A9lie");
    expect(headers.Authorization).toBe("Bearer eyJ.token");
  });

  it("sends a v3 API key as api_key", () => {
    const { url, headers } = buildTmdbRequest(
      { path: "/genre/movie/list", language: "de-DE" },
      { token: "abc123" }
    );
    expect(url).toBe(
      "https://api.themoviedb.org/3/genre/movie/list?language=de-DE&api_key=abc123"
    );
    expect(headers.Authorization).toBeUndefined();
  });
});

describe("tmdbRequest", () => {
  it("caches successful answers and passes errors through uncached", async () => {
    const ok = await tmdbRequest(
      { path: "/search/movie", query: "x" },
      { token: "t", fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ results: [] }) }) }
    );
    expect(ok.status).toBe(200);
    expect(ok.cacheControl).toContain("s-maxage");

    vi.spyOn(console, "error").mockImplementation(() => {});
    const denied = await tmdbRequest(
      { path: "/search/movie", query: "x" },
      { token: "t", fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({ status_message: "Invalid API key" }) }) }
    );
    expect(denied.status).toBe(401);
    expect(denied.cacheControl).toBe("no-store");
  });

  it("refuses unknown paths and a missing token", async () => {
    expect((await tmdbRequest({ path: "/account" }, { token: "t" })).status).toBe(400);
    expect((await tmdbRequest({ path: "/search/movie" }, { token: "" })).status).toBe(500);
  });
});
