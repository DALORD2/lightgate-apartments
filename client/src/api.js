const API_URL = import.meta.env.VITE_API_URL || "";

export async function apiRequest(path, options = {}) {
  return fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
  });
}
