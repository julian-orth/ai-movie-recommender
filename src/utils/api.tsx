import axios from "axios";

// TMDB is reached through our own /api/tmdb function, which adds the access
// token on the server; the browser never sees it.
const apiClient = axios.create({
  baseURL: "/api/tmdb",
  timeout: 10000,
  headers: {
    accept: "application/json",
  },
});

/** "/search/movie?query=x" -> { path: "/search/movie", query: "x" } */
export function toProxyParams(url: string): Record<string, string> {
  const [path, query = ""] = url.split("?");
  return { path, ...Object.fromEntries(new URLSearchParams(query)) };
}

// Generic helper for API calls
export async function apiRequest<T>(
  method: "get" | "post" | "put" | "delete",
  url: string,
  data?: unknown,
  config?: Record<string, unknown>
): Promise<T> {
  try {
    const response = await apiClient.request<T>({
      method,
      url: "",
      params: toProxyParams(url),
      data,
      ...config,
    });
    return response.data;
  } catch (error) {
    // Optionally handle errors globally here
    if (axios.isAxiosError(error)) {
      throw error;
    }
    throw new Error("An unexpected error occurred");
  }
}

export default apiClient;
