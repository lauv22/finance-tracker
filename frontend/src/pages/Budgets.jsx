import { useState, useEffect } from "react";
import api from "../api/axios";

const CATEGORIES = ["Food", "Rent", "Transport", "Shopping", "Entertainment", "Utilities", "Other"];

const cardStyle = {
  border: "1px solid #e5e4e7",
  borderRadius: "8px",
  background: "#fff",
};

const inputStyle = {
  padding: "8px",
  width: "100%",
  boxSizing: "border-box",
};

const money = (v) => `Rs. ${Number(v).toLocaleString()}`;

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
    <div
      style={{
        maxWidth: "1200px",
        margin: "0 auto",
        padding: "16px 20px",
        // Fill the screen below the navbar so the page itself never scrolls
        height: "calc(100vh - 57px)",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <h2 style={{ margin: "0 0 12px" }}>Budgets</h2>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "340px 1fr",
          gap: "16px",
          flex: 1,
          minHeight: 0,
        }}
      >
        {/* ---------- Left column: add/edit form ---------- */}
        <div style={{ overflowY: "auto", minHeight: 0 }}>
          <form
            onSubmit={handleSubmit}
            style={{
              ...cardStyle,
              padding: "14px",
              borderColor: isEditing ? "#4f46e5" : "#e5e4e7",
              background: isEditing ? "#eef2ff" : "#fff",
            }}
          >
            <p style={{ margin: "0 0 10px", fontWeight: 600, color: isEditing ? "#4338ca" : "#08060d" }}>
              {isEditing ? "Editing budget" : "Add budget"}
            </p>

            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              style={{ ...inputStyle, marginBottom: "8px" }}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <input
              type="number"
              min="1"
              step="any"
              placeholder="Monthly limit (Rs.)"
              value={monthlyLimit}
              onChange={(e) => setMonthlyLimit(e.target.value)}
              required
              style={{ ...inputStyle, marginBottom: "8px" }}
            />

            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              required
              style={{ ...inputStyle, marginBottom: "10px" }}
            />

            {error && <p style={{ color: "red", fontSize: "13px", marginBottom: "8px" }}>{error}</p>}

            <div style={{ display: "flex", gap: "8px" }}>
              <button type="submit" style={{ padding: "8px 16px", flex: 1 }}>
                {isEditing ? "Save Changes" : "Add Budget"}
              </button>
              {isEditing && (
                <button type="button" onClick={resetForm} style={{ padding: "8px 16px" }}>
                  Cancel
                </button>
              )}
            </div>
          </form>

          <p style={{ fontSize: "12px", color: "#666", marginTop: "10px", textAlign: "left" }}>
            A budget tracks the expenses in one category for one month. The bar turns amber above 80%
            and red once you go over the limit.
          </p>
        </div>

        {/* ---------- Right column: budget cards (scrolls inside its own panel) ---------- */}
        <div style={{ ...cardStyle, display: "flex", flexDirection: "column", minHeight: 0 }}>
          <div
            style={{
              padding: "12px 14px",
              borderBottom: "1px solid #e5e4e7",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "10px",
            }}
          >
            <div>
              <strong>Your budgets</strong>
              <span style={{ fontSize: "13px", color: "#666", marginLeft: "10px" }}>
                {visible.length} shown
                {overCount > 0 && (
                  <span style={{ color: "#ef4444" }}> · {overCount} over budget</span>
                )}
              </span>
            </div>
            <select
              value={activeFilter}
              onChange={(e) => setFilterMonth(e.target.value)}
              style={{ padding: "6px" }}
            >
              <option value="all">All months</option>
              {months.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div style={{ overflowY: "auto", flex: 1, padding: "12px" }}>
            {loading ? (
              <p>Loading...</p>
            ) : visible.length === 0 ? (
              <p>No budgets yet. Add one on the left.</p>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
                  gap: "12px",
                }}
              >
                {visible.map((b) => {
                  const p = progress[b.id];
                  const percent = p ? Math.min(p.percentage_used, 100) : 0;
                  const barColor = p?.over_budget ? "#ef4444" : percent > 80 ? "#f59e0b" : "#10b981";
                  const beingEdited = b.id === editingId;

                  return (
                    <div
                      key={b.id}
                      style={{
                        padding: "12px",
                        border: beingEdited ? "1px solid #4f46e5" : "1px solid #e5e4e7",
                        background: beingEdited ? "#eef2ff" : "#fff",
                        borderRadius: "8px",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                        <strong>{b.category}</strong>
                        <span style={{ fontSize: "13px", color: "#666" }}>{b.month}</span>
                      </div>

                      {p && (
                        <>
                          <div style={{ background: "#eee", borderRadius: "4px", height: "8px", overflow: "hidden" }}>
                            <div style={{ width: `${percent}%`, background: barColor, height: "100%" }} />
                          </div>
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              marginTop: "6px",
                              fontSize: "13px",
                              color: "#666",
                            }}
                          >
                            <span>{money(p.spent)} of {money(p.monthly_limit)}</span>
                            <span>{p.percentage_used}%</span>
                          </div>
                          {p.over_budget && (
                            <p style={{ color: "#ef4444", fontSize: "13px", marginTop: "4px" }}>
                              ⚠ Over budget by {money(p.spent - p.monthly_limit)}
                            </p>
                          )}
                        </>
                      )}

                      <div style={{ marginTop: "8px", display: "flex", gap: "6px" }}>
                        <button onClick={() => handleEdit(b)} style={{ padding: "3px 9px" }}>
                          Edit
                        </button>
                        <button onClick={() => handleDelete(b.id)} style={{ padding: "3px 9px" }}>
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default Budgets;