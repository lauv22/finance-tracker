import { useState, useEffect } from "react";
import api from "../api/axios";
import { formatMoney, formatMonth } from "../utils/format";
import "../styles/app.js";

const CATEGORIES = ["Food", "Rent", "Transport", "Shopping", "Entertainment", "Utilities", "Other"];

function currentMonth() {
  return new Date().toISOString().slice(0, 7); // "2026-12"
}

function Budgets() {
  const [budgets, setBudgets] = useState([]);
  const [progress, setProgress] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [category, setCategory] = useState(CATEGORIES[0]);
  const [monthlyLimit, setMonthlyLimit] = useState("");
  const [month, setMonth] = useState(currentMonth());

  // null = adding a new budget, a number = editing that budget
  const [editingId, setEditingId] = useState(null);

  // Which month's budgets to show in the list ("all" or "YYYY-MM")
  const [filterMonth, setFilterMonth] = useState("all");

  async function fetchBudgets() {
    setLoading(true);
    try {
      const res = await api.get("/budgets/");
      setBudgets(res.data);

      // Fetch progress for each budget in parallel
      const progressResults = {};
      await Promise.all(
        res.data.map(async (b) => {
          const p = await api.get(`/budgets/${b.id}/progress`);
          progressResults[b.id] = p.data;
        })
      );
      setProgress(progressResults);
    } catch (err) {
      setError("Failed to load budgets");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchBudgets();
  }, []);

  function resetForm() {
    setEditingId(null);
    setCategory(CATEGORIES[0]);
    setMonthlyLimit("");
    setMonth(currentMonth());
  }

  function handleEdit(b) {
    setError("");
    setEditingId(b.id);
    setCategory(b.category);
    setMonthlyLimit(String(b.monthly_limit));
    setMonth(b.month);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    const payload = {
      category,
      monthly_limit: parseFloat(monthlyLimit),
      month,
    };

    try {
      if (editingId) {
        await api.put(`/budgets/${editingId}`, payload);
      } else {
        await api.post("/budgets/", payload);
      }
      resetForm();
      fetchBudgets();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(
        typeof detail === "string"
          ? detail
          : editingId
          ? "Failed to update budget"
          : "Failed to add budget"
      );
    }
  }

  async function handleDelete(id) {
    try {
      await api.delete(`/budgets/${id}`);
      if (editingId === id) resetForm();
      fetchBudgets();
    } catch (err) {
      setError("Failed to delete budget");
    }
  }

  // Months that have at least one budget, newest first (for the filter dropdown)
  const months = [...new Set(budgets.map((b) => b.month))].sort().reverse();
  // If the selected month no longer has budgets (e.g. after a delete), fall back to "all"
  const activeFilter = filterMonth === "all" || months.includes(filterMonth) ? filterMonth : "all";

  const visible = budgets
    .filter((b) => activeFilter === "all" || b.month === activeFilter)
    .sort((a, b) => b.month.localeCompare(a.month) || a.category.localeCompare(b.category));

  const overCount = visible.filter((b) => progress[b.id]?.over_budget).length;
  const isEditing = editingId !== null;

  return (
    <div className="app-shell">
      <div className="app-page">
        <h1 className="sr-only">Budgets</h1>

        <div className="split">
          {/* ---------- Left: add / edit form ---------- */}
          <div className="side">
            <form onSubmit={handleSubmit} className={`panel form-panel ${isEditing ? "editing" : ""}`}>
              <h2>{isEditing ? "Editing budget" : "Add budget"}</h2>

              <div className="field">
                <label htmlFor="budget-category">Category</label>
                <select
                  id="budget-category"
                  className="control"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="budget-limit">Monthly limit (Rs.)</label>
                <input
                  id="budget-limit"
                  className="control"
                  type="number"
                  min="1"
                  step="any"
                  placeholder="e.g. 5000"
                  value={monthlyLimit}
                  onChange={(e) => setMonthlyLimit(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="budget-month">Month</label>
                <input
                  id="budget-month"
                  className="control"
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  required
                />
              </div>

              {error && <p className="form-error">{error}</p>}

              <div className="form-actions">
                <button type="submit" className="btn btn-primary">
                  {isEditing ? "Save changes" : "Add budget"}
                </button>
                {isEditing && (
                  <button type="button" className="btn" onClick={resetForm}>
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <p className="note">
              A budget tracks the expenses in one category for one month. The bar turns amber above 80% and red
              once you go over the limit.
            </p>
          </div>

          {/* ---------- Right: budget cards ---------- */}
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2 style={{ display: "inline" }}>Your budgets</h2>
                <span className="panel-meta" style={{ marginLeft: 10 }}>
                  {visible.length} shown
                  {overCount > 0 && `, ${overCount} over budget`}
                </span>
              </div>
              <select
                className="control compact"
                value={activeFilter}
                onChange={(e) => setFilterMonth(e.target.value)}
                aria-label="Filter by month"
              >
                <option value="all">All months</option>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {formatMonth(m)}
                  </option>
                ))}
              </select>
            </div>

            <div className="panel-body">
              {loading ? (
                <p className="empty" style={{ padding: 0 }}>Loading...</p>
              ) : visible.length === 0 ? (
                <p className="empty" style={{ padding: 0 }}>No budgets yet. Add one on the left.</p>
              ) : (
                <div className="card-grid">
                  {visible.map((b) => {
                    const p = progress[b.id];
                    const percent = p ? Math.min(p.percentage_used, 100) : 0;
                    const meterClass = p?.over_budget ? "over" : percent > 80 ? "warn" : "";

                    return (
                      <div key={b.id} className={`item-card ${b.id === editingId ? "editing" : ""}`}>
                        <div className="item-top">
                          <span className="item-name">{b.category}</span>
                          <span className="item-sub">{formatMonth(b.month)}</span>
                        </div>

                        {p ? (
                          <>
                            <div>
                              <span className="item-figure">{formatMoney(p.spent)}</span>{" "}
                              <span className="item-sub">of {formatMoney(p.monthly_limit)}</span>
                            </div>
                            <div className={`meter ${meterClass}`}>
                              <span style={{ width: `${percent}%` }} />
                            </div>
                            <div className="item-line">
                              <span className={p.over_budget ? "over" : ""}>
                                {p.over_budget
                                  ? `Over by ${formatMoney(p.spent - p.monthly_limit)}`
                                  : `${formatMoney(p.remaining)} left`}
                              </span>
                              <span>{p.percentage_used}% used</span>
                            </div>
                          </>
                        ) : (
                          <p className="item-sub">Loading progress...</p>
                        )}

                        <div className="item-actions">
                          <button type="button" className="btn-quiet" onClick={() => handleEdit(b)}>
                            Edit
                          </button>
                          <button type="button" className="btn-quiet danger" onClick={() => handleDelete(b.id)}>
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default Budgets;