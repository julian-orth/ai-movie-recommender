# Vercel Deployment Guide

## Environment variables

Set these in Vercel (Project → Settings → Environment Variables) and, for
local development, in `.env` (see `.env.example`).

| Variable | Where it is used | Notes |
| --- | --- | --- |
| `TMDB_API_KEY` | `/api/tmdb` (server only) | TMDB "API Read Access Token" (`eyJ…`) or v3 API key |
| `OPENROUTER_API_KEY` | `/api/recommend` (server only) | https://openrouter.ai/keys |
| `OPENROUTER_MODELS` | `/api/recommend` (optional) | Comma-separated preferred models |
| `VITE_FIREBASE_*` | Browser | Public Firebase web config |

Secrets must **not** have a `VITE_` prefix: Vite ships every `VITE_` variable
that the client code reads to the browser. The old names
`VITE_TMDB_API_KEY` and `VITE_OPENROUTER_API_KEY` are still accepted by the
server as a fallback.

Redeploy after changing a variable.

## How the API works

- `GET /api/recommend?q=<search>&n=<count>` builds the prompt on the server
  and returns `{ titles }`. It uses OpenRouter's free models: the list of
  currently free models is read from OpenRouter at runtime, preferred models
  are tried first, and up to three models are tried per request. Retired free
  models therefore drop out without a code change.
- Successful answers are cached by Vercel's CDN for a day, so the homepage
  picks and quick-search tags cost almost no requests.
- `GET /api/tmdb?path=/search/movie&query=…` forwards read-only TMDB requests
  and adds the token on the server.

## Free tier limits

OpenRouter allows 50 free-model requests per day on an account that has
bought less than 10 credits, and 1000 per day after buying 10 credits once.

## Local development

```bash
npm run dev
```

Starts Vite on `http://localhost:5173` and the Express server on
`http://localhost:4000`, which serves the same handlers as the Vercel
functions. Vite proxies `/api/*` to it.
