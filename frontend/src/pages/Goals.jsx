import { useState, useEffect } from "react";
import api from "../api/axios";
import { formatMoney, formatDate } from "../utils/format";
import "../styles/app.js";

const today = () => new Date().toISOString().split("T")[0];
const statusLabel = (s) => s.charAt(0).toUpperCase() + s.slice(1);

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
    <div className="app-shell">
      <div className="app-page">
        <h1 className="sr-only">Savings goals</h1>

        <div className="split">
          {/* ---------- Left: create / edit form ---------- */}
          <div className="side">
            <form onSubmit={handleSubmit} className={`panel form-panel ${isEditing ? "editing" : ""}`}>
              <h2>{isEditing ? "Editing goal" : "Create goal"}</h2>

              <div className="field">
                <label htmlFor="goal-name">Goal name</label>
                <input
                  id="goal-name"
                  className="control"
                  type="text"
                  placeholder="e.g. Pokhara trip"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="goal-target">Target amount (Rs.)</label>
                <input
                  id="goal-target"
                  className="control"
                  type="number"
                  min="1"
                  step="any"
                  placeholder="e.g. 8000"
                  value={targetAmount}
                  onChange={(e) => setTargetAmount(e.target.value)}
                  required
                />
              </div>

              <div className="form-row">
                <div className="field">
                  <label htmlFor="goal-start">Start date</label>
                  <input
                    id="goal-start"
                    className="control"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="goal-end">Target date</label>
                  <input
                    id="goal-end"
                    className="control"
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              {error && <p className="form-error">{error}</p>}

              <div className="form-actions">
                <button type="submit" className="btn btn-primary">
                  {isEditing ? "Save changes" : "Create goal"}
                </button>
                {isEditing && (
                  <button type="button" className="btn" onClick={resetForm}>
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <p className="note">
              The app works out how much to save each month from your target amount and dates, and recalculates
              it every time you add a contribution.
            </p>
          </div>

          {/* ---------- Right: goal cards ---------- */}
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2 style={{ display: "inline" }}>Your goals</h2>
                <span className="panel-meta" style={{ marginLeft: 10 }}>
                  {activeCount} active, {formatMoney(totalSaved)} saved of {formatMoney(totalTarget)}
                </span>
              </div>
              <select
                className="control compact"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
              >
                <option value="all">All goals</option>
                <option value="active">Active</option>
                <option value="completed">Completed</option>
              </select>
            </div>

            <div className="panel-body">
              {loading ? (
                <p className="empty" style={{ padding: 0 }}>Loading...</p>
              ) : visible.length === 0 ? (
                <p className="empty" style={{ padding: 0 }}>
                  {goals.length === 0
                    ? "No savings goals yet. Create one on the left."
                    : "No goals match this filter."}
                </p>
              ) : (
                <div className="card-grid">
                  {visible.map((g) => {
                    const percent = Math.min((g.current_saved / g.target_amount) * 100, 100);
                    const completed = g.status === "completed";

                    return (
                      <div key={g.id} className={`item-card ${g.id === editingId ? "editing" : ""}`}>
                        <div className="item-top">
                          <span className="item-name">{g.name}</span>
                          <span className={`badge ${completed ? "done" : ""}`}>{statusLabel(g.status)}</span>
                        </div>

                        <div>
                          <span className="item-figure">{formatMoney(g.current_saved)}</span>{" "}
                          <span className="item-sub">of {formatMoney(g.target_amount)}</span>
                        </div>

                        <div className={`meter ${completed ? "done" : ""}`}>
                          <span style={{ width: `${percent}%` }} />
                        </div>

                        <div className="item-line">
                          <span>
                            {completed ? "Goal reached" : `Needs ${formatMoney(g.monthly_contribution)} a month`}
                          </span>
                          <span>{percent.toFixed(0)}%</span>
                        </div>
                        <div className="item-sub">Target date: {formatDate(g.target_date)}</div>

                        {g.status === "active" && (
                          <div className="contribute">
                            <input
                              className="control"
                              type="number"
                              min="1"
                              step="any"
                              placeholder="Amount"
                              aria-label={`Contribution to ${g.name}`}
                              value={contributionAmount[g.id] || ""}
                              onChange={(e) =>
                                setContributionAmount((prev) => ({ ...prev, [g.id]: e.target.value }))
                              }
                            />
                            <button type="button" className="btn" onClick={() => handleContribute(g.id)}>
                              Contribute
                            </button>
                          </div>
                        )}

                        <div className="item-actions">
                          <button type="button" className="btn-quiet" onClick={() => handleEdit(g)}>
                            Edit
                          </button>
                          <button type="button" className="btn-quiet danger" onClick={() => handleDelete(g.id)}>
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

export default Goals;