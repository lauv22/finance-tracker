import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import PasswordField from "../components/PasswordField";
import api from "../api/axios";
import { errorMessage } from "../api/errors";

function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [linkProblem, setLinkProblem] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await api.post("/users/reset-password", { token, new_password: password });
      setDone(true);
    } catch (err) {
      // A 400 means the link is expired, already used, or was never valid
      if (err.response?.status === 400) {
        setLinkProblem(true);
      }
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  // The password was changed
  if (done) {
    return (
      <AuthLayout>
        <h1>Password reset</h1>
        <p className="auth-sub">Your password has been changed. Log in with your new password.</p>
        <button type="button" className="btn-primary" onClick={() => navigate("/login")}>
          Log in
        </button>
      </AuthLayout>
    );
  }

  // The link is missing its token, or the server said it can't be used
  if (!token || linkProblem) {
    return (
      <AuthLayout>
        <h1>This link can't be used</h1>
        <p className="auth-sub">
          {linkProblem && error
            ? error
            : "The reset link is incomplete. Request a new one to continue."}
        </p>
        <button
          type="button"
          className="btn-primary"
          onClick={() => navigate("/forgot-password")}
        >
          Request a new link
        </button>
        <p className="auth-switch">
          <Link to="/login" className="auth-link">
            Back to log in
          </Link>
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <h1>Choose a new password</h1>
      <p className="auth-sub">Enter the new password for your account.</p>

      <form onSubmit={handleSubmit}>
        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}

        <PasswordField
          id="new-password"
          label="New password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          hint="At least 8 characters."
          minLength={8}
          maxLength={72}
        />

        <button type="submit" className="btn-primary" disabled={submitting}>
          {submitting ? "Resetting..." : "Reset password"}
        </button>
      </form>

      <p className="auth-switch">
        <Link to="/login" className="auth-link">
          Back to log in
        </Link>
      </p>
    </AuthLayout>
  );
}

export default ResetPassword;