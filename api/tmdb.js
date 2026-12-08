// Vercel Serverless Function: GET /api/tmdb?path=/search/movie&query=...
// Forwards read-only requests to TMDB so the access token stays on the
// server instead of being shipped in the browser bundle.
import { tmdbRequest } from "./_lib/tmdb-core.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { status, body, cacheControl } = await tmdbRequest(req.query ?? {}, {
    token: process.env.TMDB_API_KEY || process.env.VITE_TMDB_API_KEY,
    baseUrl: process.env.TMDB_API_BASE_URL || process.env.VITE_TMDB_API_BASE_URL,
  });
  res.setHeader("Cache-Control", cacheControl);
  return res.status(status).json(body);
}
