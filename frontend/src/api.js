const defaultApiUrl = import.meta.env.PROD
  ? "https://ondc-trimurya.onrender.com/api"
  : "http://localhost:5000/api";
const API_URL = import.meta.env.VITE_API_URL || defaultApiUrl;

export async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...options.headers
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export { API_URL };
