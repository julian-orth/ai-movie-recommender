// server/index.js
// Local development server: serves the same handlers as the Vercel
// functions in /api, so `npm run dev` behaves like production.
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from the project root before the handlers read process.env
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const { default: recommendHandler } = await import("../api/recommend.js");
const { default: tmdbHandler } = await import("../api/tmdb.js");

const app = express();
app.use(cors());

app.get("/api/recommend", recommendHandler);
app.get("/api/tmdb", tmdbHandler);

const PORT = 4000;
app.listen(PORT, () => {
  const has = (...keys) => keys.some((k) => process.env[k]);
  console.log(`Server running on port ${PORT}`);
  console.log(
    `OpenRouter key ${has("OPENROUTER_API_KEY", "VITE_OPENROUTER_API_KEY") ? "found" : "NOT FOUND"}, ` +
      `TMDB token ${has("TMDB_API_KEY", "VITE_TMDB_API_KEY") ? "found" : "NOT FOUND"}`
  );
});
