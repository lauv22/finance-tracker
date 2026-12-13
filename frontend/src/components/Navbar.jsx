import { NavLink, Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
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

  function handleLogout() {
    logout();
    navigate("/login");
  }

  const initial = (user?.username?.[0] || "?").toUpperCase();

  return (
    <nav className="navbar">
      <div className="navbar-left">
        <Link to="/" className="brand">
          <span className="brand-mark">₹</span>
          <span className="brand-text">FinTrack</span>
        </Link>

        <div className="nav-links">
          {LINKS.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end} className="nav-link">
              {link.label}
            </NavLink>
          ))}
        </div>
      </div>

      <div className="navbar-right">
        <div className="user-chip">
          <span className="avatar">{initial}</span>
          <span className="username">{user?.username}</span>
        </div>
        <button onClick={handleLogout} className="logout-btn">
          Logout
        </button>
      </div>
    </nav>
  );
}

export default Navbar;