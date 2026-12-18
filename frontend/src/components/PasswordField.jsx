import { useState } from "react";

// A password input with a Show / Hide button.
// `action` is an optional element shown on the right of the label (e.g. a "Forgot password?" link).
function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  hint,
  action,
  minLength,
  maxLength,
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="field">
      <div className="field-row">
        <label htmlFor={id}>{label}</label>
        {action}
      </div>
      <div className="password-wrap">
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          minLength={minLength}
          maxLength={maxLength}
          required
        />
        <button
          type="button"
          className="toggle"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export default PasswordField;