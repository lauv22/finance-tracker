import { useState, useEffect, useRef } from "react";
import { NavLink, Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import "../styles/app.js";
import "./Navbar.css";

const LINKS = [
  { to: "/", label: "Dashboard", end: true },
  { to: "/transactions", label: "Transactions" },
  { to: "/budgets", label: "Budgets" },
  { to: "/goals", label: "Goals" },
];

function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);

  // While the menu is open: close it when clicking elsewhere or pressing Escape
  useEffect(() => {
    if (!open) return;

    function handlePointerDown(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    function handleKeyDown(e) {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleLogout() {
    setOpen(false);
    logout();
    navigate("/login");
  }

  // Close when keyboard focus moves somewhere outside the menu
  function handleBlur(e) {
    if (e.relatedTarget && wrapRef.current && !wrapRef.current.contains(e.relatedTarget)) {
      setOpen(false);
    }
  }

  const initial = (user?.username?.[0] || "?").toUpperCase();

  return (
    <nav className="navbar" aria-label="Main">
      <div className="navbar-left">
        <Link to="/" className="brand">
          FinTrack
        </Link>

        <div className="nav-links">
          {LINKS.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end} className="nav-link">
              {link.label}
            </NavLink>
          ))}
        </div>
      </div>

      <div
        className="user-wrap"
        ref={wrapRef}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onBlur={handleBlur}
      >
        <button
          ref={buttonRef}
          type="button"
          className="user-button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <span className="avatar">{initial}</span>
          <span className="username">{user?.username}</span>
          <svg className={`chevron ${open ? "open" : ""}`} width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path
              d="M3 4.5 6 7.5 9 4.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        {open && (
          <div className="user-menu">
            <div className="user-menu-card" role="menu">
              <div className="user-menu-head">
                <div className="user-menu-name">{user?.username}</div>
                <div className="user-menu-email">{user?.email}</div>
              </div>
              <button type="button" role="menuitem" className="menu-item" onClick={handleLogout}>
                Log out
              </button>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}

export default Navbar;