import { useState, useEffect } from "react";
import api from "../api/axios";

function Goals() {
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [name, setName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [targetDate, setTargetDate] = useState("");

  const [contributionAmount, setContributionAmount] = useState({});

  async function fetchGoals() {
    setLoading(true);
    try {
      const res = await api.get("/goals/");
      setGoals(res.data);
    } catch (err) {
      setError("Failed to load goals");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchGoals();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    try {
      await api.post("/goals/", {
        name,
        target_amount: parseFloat(targetAmount),
        start_date: startDate,
        target_date: targetDate,
      });
      setName("");
      setTargetAmount("");
      setTargetDate("");
      fetchGoals();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(detail || "Failed to create goal");
    }
  }

  async function handleContribute(goalId) {
    const amount = parseFloat(contributionAmount[goalId]);
    if (!amount || amount <= 0) return;

    try {
      await api.post(`/goals/${goalId}/contribute`, { amount });
      setContributionAmount((prev) => ({ ...prev, [goalId]: "" }));
      fetchGoals();
    } catch (err) {
      setError("Failed to add contribution");
    }
  }

  async function handleDelete(id) {
    try {
      await api.delete(`/goals/${id}`);
      fetchGoals();
    } catch (err) {
      setError("Failed to delete goal");
    }
  }

  return (
    <div style={{ maxWidth: "700px", margin: "40px auto", padding: "20px" }}>
      <h2>Savings Goals</h2>

      <form onSubmit={handleSubmit} style={{ marginBottom: "30px", padding: "16px", border: "1px solid #ddd", borderRadius: "8px" }}>
        <div style={{ display: "flex", gap: "10px", marginBottom: "10px" }}>
          <input
            type="text"
            placeholder="Goal name (e.g. Pokhara Trip)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            style={{ flex: 1, padding: "8px" }}
          />
          <input
            type="number"
            placeholder="Target amount"
            value={targetAmount}
            onChange={(e) => setTargetAmount(e.target.value)}
            required
            style={{ padding: "8px" }}
          />
        </div>
        <div style={{ display: "flex", gap: "10px", marginBottom: "10px" }}>
          <label style={{ fontSize: "14px", color: "#666" }}>
            Start date
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
              style={{ display: "block", padding: "8px", marginTop: "4px" }}
            />
          </label>
          <label style={{ fontSize: "14px", color: "#666" }}>
            Target date
            <input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              required
              style={{ display: "block", padding: "8px", marginTop: "4px" }}
            />
          </label>
        </div>
        {error && <p style={{ color: "red" }}>{error}</p>}
        <button type="submit" style={{ padding: "8px 20px" }}>Create Goal</button>
      </form>

      {loading ? (
        <p>Loading...</p>
      ) : goals.length === 0 ? (
        <p>No savings goals yet.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {goals.map((g) => {
            const percent = Math.min((g.current_saved / g.target_amount) * 100, 100);

            return (
              <div key={g.id} style={{ padding: "16px", border: "1px solid #ddd", borderRadius: "8px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                  <strong>{g.name}</strong>
                  <span style={{ textTransform: "capitalize", color: g.status === "completed" ? "green" : "#666" }}>
                    {g.status}
                  </span>
                </div>

                <div style={{ background: "#eee", borderRadius: "4px", height: "10px", overflow: "hidden" }}>
                  <div style={{ width: `${percent}%`, background: "#4f46e5", height: "100%" }} />
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: "6px", fontSize: "14px", color: "#666" }}>
                  <span>Rs. {g.current_saved} of Rs. {g.target_amount}</span>
                  <span>{percent.toFixed(0)}%</span>
                </div>
                <p style={{ fontSize: "14px", color: "#666", marginTop: "4px" }}>
                  Target: {g.target_date} · Rs. {g.monthly_contribution}/month needed
                </p>

                {g.status === "active" && (
                  <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
                    <input
                      type="number"
                      placeholder="Amount"
                      value={contributionAmount[g.id] || ""}
                      onChange={(e) =>
                        setContributionAmount((prev) => ({ ...prev, [g.id]: e.target.value }))
                      }
                      style={{ flex: 1, padding: "6px" }}
                    />
                    <button onClick={() => handleContribute(g.id)} style={{ padding: "6px 14px" }}>
                      Add Contribution
                    </button>
                  </div>
                )}

                <button onClick={() => handleDelete(g.id)} style={{ marginTop: "8px", padding: "4px 10px" }}>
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

export default Goals;