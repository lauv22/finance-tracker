import { useState, useEffect } from "react";
import api from "../api/axios";

const CATEGORIES = ["Food", "Rent", "Transport", "Shopping", "Entertainment", "Utilities", "Other"];

function currentMonth() {
  return new Date().toISOString().slice(0, 7); // "2026-09"
}

function Budgets() {
  const [budgets, setBudgets] = useState([]);
  const [progress, setProgress] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [category, setCategory] = useState(CATEGORIES[0]);
  const [monthlyLimit, setMonthlyLimit] = useState("");
  const [month, setMonth] = useState(currentMonth());

  async function fetchBudgets() {
    setLoading(true);
    try {
      const res = await api.get("/budgets/");
      setBudgets(res.data);

      // Fetch progress for each budget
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

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    try {
      await api.post("/budgets/", {
        category,
        monthly_limit: parseFloat(monthlyLimit),
        month,
      });
      setMonthlyLimit("");
      fetchBudgets();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(detail || "Failed to add budget");
    }
  }

  async function handleDelete(id) {
    try {
      await api.delete(`/budgets/${id}`);
      fetchBudgets();
    } catch (err) {
      setError("Failed to delete budget");
    }
  }

  return (
    <div style={{ maxWidth: "700px", margin: "40px auto", padding: "20px" }}>
      <h2>Budgets</h2>

      <form onSubmit={handleSubmit} style={{ marginBottom: "30px", padding: "16px", border: "1px solid #ddd", borderRadius: "8px" }}>
        <div style={{ display: "flex", gap: "10px", marginBottom: "10px" }}>
          <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ padding: "8px" }}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input
            type="number"
            placeholder="Monthly limit"
            value={monthlyLimit}
            onChange={(e) => setMonthlyLimit(e.target.value)}
            required
            style={{ flex: 1, padding: "8px" }}
          />
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            required
            style={{ padding: "8px" }}
          />
        </div>
        {error && <p style={{ color: "red" }}>{error}</p>}
        <button type="submit" style={{ padding: "8px 20px" }}>Add Budget</button>
      </form>

      {loading ? (
        <p>Loading...</p>
      ) : budgets.length === 0 ? (
        <p>No budgets yet.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {budgets.map((b) => {
            const p = progress[b.id];
            const percent = p ? Math.min(p.percentage_used, 100) : 0;
            const barColor = p?.over_budget ? "#ef4444" : percent > 80 ? "#f59e0b" : "#10b981";

            return (
              <div key={b.id} style={{ padding: "16px", border: "1px solid #ddd", borderRadius: "8px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                  <strong>{b.category}</strong>
                  <span>{b.month}</span>
                </div>
                {p && (
                  <>
                    <div style={{ background: "#eee", borderRadius: "4px", height: "10px", overflow: "hidden" }}>
                      <div
                        style={{
                          width: `${percent}%`,
                          background: barColor,
                          height: "100%",
                        }}
                      />
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", marginTop: "6px", fontSize: "14px", color: "#666" }}>
                      <span>Rs. {p.spent} spent of Rs. {p.monthly_limit}</span>
                      <span>{p.percentage_used}%</span>
                    </div>
                    {p.over_budget && (
                      <p style={{ color: "#ef4444", fontSize: "14px", marginTop: "4px" }}>⚠ Over budget!</p>
                    )}
                  </>
                )}
                <button onClick={() => handleDelete(b.id)} style={{ marginTop: "8px", padding: "4px 10px" }}>
                  Delete
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default Budgets;