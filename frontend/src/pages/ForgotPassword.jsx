import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import api from "../api/axios";
import { errorMessage } from "../api/errors";

function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sentMessage, setSentMessage] = useState("");
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await api.post("/users/forgot-password", { email: email.trim() });
      setSentMessage(res.data.message);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  // After the request: the same screen whether or not the email has an account
  if (sentMessage) {
    return (
      <AuthLayout>
        <h1>Check your email</h1>
        <p className="auth-sub">
          {sentMessage} The link works once and expires soon.
        </p>
        <button type="button" className="btn-primary" onClick={() => navigate("/login")}>
          Back to log in
        </button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <h1>Forgot your password?</h1>
      <p className="auth-sub">
        Enter the email you signed up with and we'll send you a link to reset it.
      </p>

      <form onSubmit={handleSubmit}>
        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}

        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            autoFocus
            required
          />
        </div>

        <button type="submit" className="btn-primary" disabled={submitting}>
          {submitting ? "Sending..." : "Send reset link"}
        </button>
      </form>

      <p className="auth-switch">
        Remembered it?{" "}
        <Link to="/login" className="auth-link">
          Log in
        </Link>
      </p>
    </AuthLayout>
  );
}

export default ForgotPassword;