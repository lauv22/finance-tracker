import axios from "axios";

// In development this falls back to your local backend.
// When deployed, VITE_API_URL is set to the live backend's address.
const baseURL = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

const api = axios.create({ baseURL });

// Automatically attach the JWT token (if we have one) to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("access_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// If the saved token has expired (they last 60 minutes), clear it and go to the login page
// instead of leaving every page showing errors.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const hadToken = !!localStorage.getItem("access_token");
    const isLoginCall = error.config?.url?.includes("/users/login");
    if (error.response?.status === 401 && hadToken && !isLoginCall) {
      localStorage.removeItem("access_token");
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

export default api;