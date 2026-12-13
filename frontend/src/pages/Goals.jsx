import { useState, useEffect } from "react";
import api from "../api/axios";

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
const today = () => new Date().toISOString().split("T")[0];

function Goals() {
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [name, setName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [targetDate, setTargetDate] = useState("");

  // null = creating a new goal, a number = editing that goal
  const [editingId, setEditingId] = useState(null);

  // One contribution input per goal, keyed by goal id
  const [contributionAmount, setContributionAmount] = useState({});

  // "all", "active" or "completed"
  const [statusFilter, setStatusFilter] = useState("all");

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

  function resetForm() {
    setEditingId(null);
    setName("");
    setTargetAmount("");
    setStartDate(today());
    setTargetDate("");
  }

  function handleEdit(g) {
    setError("");
    setEditingId(g.id);
    setName(g.name);
    setTargetAmount(String(g.target_amount));
    setStartDate(g.start_date);
    setTargetDate(g.target_date);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    const payload = {
      name,
      target_amount: parseFloat(targetAmount),
      start_date: startDate,
      target_date: targetDate,
    };

    try {
      if (editingId) {
        await api.put(`/goals/${editingId}`, payload);
      } else {
        await api.post("/goals/", payload);
      }
      resetForm();
      fetchGoals();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(
        typeof detail === "string"
          ? detail
          : editingId
          ? "Failed to update goal"
          : "Failed to create goal"
      );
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
      if (editingId === id) resetForm();
      fetchGoals();
    } catch (err) {
      setError("Failed to delete goal");
    }
  }

  const visible = goals.filter((g) => statusFilter === "all" || g.status === statusFilter);

  const totalSaved = goals.reduce((sum, g) => sum + g.current_saved, 0);
  const totalTarget = goals.reduce((sum, g) => sum + g.target_amount, 0);
  const activeCount = goals.filter((g) => g.status === "active").length;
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
      <h2 style={{ margin: "0 0 12px" }}>Savings Goals</h2>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "340px 1fr",
          gap: "16px",
          flex: 1,
          minHeight: 0,
        }}
      >
        {/* ---------- Left column: create/edit form ---------- */}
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
              {isEditing ? "Editing goal" : "Create goal"}
            </p>

            <input
              type="text"
              placeholder="Goal name (e.g. Pokhara Trip)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              style={{ ...inputStyle, marginBottom: "8px" }}
            />

            <input
              type="number"
              min="1"
              step="any"
              placeholder="Target amount (Rs.)"
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              required
              style={{ ...inputStyle, marginBottom: "8px" }}
            />

            <label style={{ display: "block", fontSize: "12px", color: "#666", marginBottom: "8px", textAlign: "left" }}>
              Start date
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
                style={{ ...inputStyle, marginTop: "3px" }}
              />
            </label>

            <label style={{ display: "block", fontSize: "12px", color: "#666", marginBottom: "10px", textAlign: "left" }}>
              Target date
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                required
                style={{ ...inputStyle, marginTop: "3px" }}
              />
            </label>

            {error && <p style={{ color: "red", fontSize: "13px", marginBottom: "8px" }}>{error}</p>}

            <div style={{ display: "flex", gap: "8px" }}>
              <button type="submit" style={{ padding: "8px 16px", flex: 1 }}>
                {isEditing ? "Save Changes" : "Create Goal"}
              </button>
              {isEditing && (
                <button type="button" onClick={resetForm} style={{ padding: "8px 16px" }}>
                  Cancel
                </button>
              )}
            </div>
          </form>

          <p style={{ fontSize: "12px", color: "#666", marginTop: "10px", textAlign: "left" }}>
            The app works out how much to save each month from your target amount and dates, and
            recalculates it every time you add a contribution.
          </p>
        </div>

        {/* ---------- Right column: goal cards (scrolls inside its own panel) ---------- */}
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
              <strong>Your goals</strong>
              <span style={{ fontSize: "13px", color: "#666", marginLeft: "10px" }}>
                {activeCount} active · {money(totalSaved)} saved of {money(totalTarget)}
              </span>
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ padding: "6px" }}
            >
              <option value="all">All goals</option>
              <option value="active">Active</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          <div style={{ overflowY: "auto", flex: 1, padding: "12px" }}>
            {loading ? (
              <p>Loading...</p>
            ) : visible.length === 0 ? (
              <p>{goals.length === 0 ? "No savings goals yet. Create one on the left." : "No goals match this filter."}</p>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
                  gap: "12px",
                }}
              >
                {visible.map((g) => {
                  const percent = Math.min((g.current_saved / g.target_amount) * 100, 100);
                  const beingEdited = g.id === editingId;
                  const completed = g.status === "completed";

                  return (
                    <div
                      key={g.id}
                      style={{
                        padding: "12px",
                        border: beingEdited ? "1px solid #4f46e5" : "1px solid #e5e4e7",
                        background: beingEdited ? "#eef2ff" : "#fff",
                        borderRadius: "8px",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                        <strong>{g.name}</strong>
                        <span
                          style={{
                            fontSize: "12px",
                            textTransform: "capitalize",
                            color: completed ? "#166534" : "#666",
                            background: completed ? "#dcfce7" : "#f3f4f6",
                            padding: "2px 8px",
                            borderRadius: "10px",
                          }}
                        >
                          {g.status}
                        </span>
                      </div>

                      <div style={{ background: "#eee", borderRadius: "4px", height: "8px", overflow: "hidden" }}>
                        <div
                          style={{
                            width: `${percent}%`,
                            background: completed ? "#10b981" : "#4f46e5",
                            height: "100%",
                          }}
                        />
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
                        <span>{money(g.current_saved)} of {money(g.target_amount)}</span>
                        <span>{percent.toFixed(0)}%</span>
                      </div>
                      <p style={{ fontSize: "13px", color: "#666", marginTop: "4px", textAlign: "left" }}>
                        By {g.target_date}
                        {!completed && ` · ${money(g.monthly_contribution)}/month needed`}
                      </p>

                      {g.status === "active" && (
                        <div style={{ display: "flex", gap: "6px", marginTop: "8px" }}>
                          <input
                            type="number"
                            min="1"
                            step="any"
                            placeholder="Amount"
                            value={contributionAmount[g.id] || ""}
                            onChange={(e) =>
                              setContributionAmount((prev) => ({ ...prev, [g.id]: e.target.value }))
                            }
                            style={{ flex: 1, padding: "6px", minWidth: 0 }}
                          />
                          <button onClick={() => handleContribute(g.id)} style={{ padding: "6px 12px" }}>
                            Contribute
                          </button>
                        </div>
                      )}

                      <div style={{ marginTop: "8px", display: "flex", gap: "6px" }}>
                        <button onClick={() => handleEdit(g)} style={{ padding: "3px 9px" }}>
                          Edit
                        </button>
                        <button onClick={() => handleDelete(g.id)} style={{ padding: "3px 9px" }}>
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

export default Goals;