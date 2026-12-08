// Vercel Serverless Function: GET /api/recommend?q=<search text>&n=<count>
// Returns { titles: string[] }.
import {
  RecommendError,
  clampCount,
  normalizeQuery,
  recommend,
} from "./_lib/recommend-core.js";

// The same search returns the same kind of list for a day. Letting Vercel's
// CDN answer repeats (the homepage picks, the quick-search tags) keeps the
// free OpenRouter quota for new searches.
const CACHE_HIT = "public, max-age=0, s-maxage=86400, stale-while-revalidate=604800";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const query = normalizeQuery(req.query?.q);
  if (!query) {
    return res.status(400).json({ error: "Missing search text" });
  }

  try {
    const { titles, model } = await recommend(query, clampCount(req.query?.n), {
      apiKey: process.env.OPENROUTER_API_KEY || process.env.VITE_OPENROUTER_API_KEY,
    });
    console.log(`AI reply from ${model}`);
    res.setHeader("Cache-Control", CACHE_HIT);
    return res.status(200).json({ titles });
  } catch (error) {
    const status = error instanceof RecommendError ? error.status : 500;
    console.error("Recommendation failed:", error.message);
    res.setHeader("Cache-Control", "no-store");
    return res.status(status).json({ error: error.message });
  }
}
