// Public client configuration (Firebase web config is public by design).
//
// Each variable is read with a static `import.meta.env.VITE_X` access. A
// dynamic lookup such as `import.meta.env[key]` makes Vite inline the whole
// env object, which would put every VITE_ variable, secrets included, into
// the browser bundle. Secrets (OpenRouter, TMDB) are read only by /api.
export const env = {
  FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY ?? "",
  FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? "",
  FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? "",
  FIREBASE_STORAGE_BUCKET: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? "",
  FIREBASE_MESSAGING_SENDER_ID:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? "",
  FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID ?? "",
};
