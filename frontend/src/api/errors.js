const FIELD_LABELS = {
  email: "Email",
  username: "Username",
  password: "Password",
  new_password: "New password",
};

// Turns an error from the API into a message a person can act on
export function errorMessage(err, fallback = "Something went wrong. Please try again.") {
  // No response at all means the server could not be reached
  if (!err?.response) {
    return "Can't reach the server. Check that the backend is running and try again.";
  }

  const detail = err.response.data?.detail;

  // Our own errors come back as plain text
  if (typeof detail === "string") return detail;

  // Validation errors come back as a list; show the first one
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    const field = first.loc?.[first.loc.length - 1];
    const label = FIELD_LABELS[field];
    const message = first.msg || fallback;
    return label ? `${label}: ${message}` : message;
  }

  return fallback;
}