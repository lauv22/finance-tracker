import "@fontsource/public-sans/400.css";
import "@fontsource/public-sans/500.css";
import "@fontsource/public-sans/600.css";
import "@fontsource/public-sans/700.css";
import "./Auth.css";

function AuthLayout({ children }) {
  return (
    <div className="auth">
      <main className="auth-card">
        <div className="brand-name">FinTrack</div>
        {children}
      </main>
    </div>
  );
}

export default AuthLayout;