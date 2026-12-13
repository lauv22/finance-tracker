import { useState, useEffect, useRef } from "react";
import api from "../api/axios";

const CATEGORIES = ["Food", "Rent", "Transport", "Shopping", "Entertainment", "Utilities", "Other"];

const today = () => new Date().toISOString().split("T")[0];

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

// Lets the user download an example file showing the expected CSV format
function downloadTemplate() {
  const csv =
    "date,description,amount,type\n" +
    "2026-12-01,lunch at cafe,350,expense\n" +
    "2026-12-05,monthly salary,35000,income\n";
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "transactions_template.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function Transactions() {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [amount, setAmount] = useState("");
  const [type, setType] = useState("expense");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(today);

  // null = adding a new transaction, a number = editing that transaction
  const [editingId, setEditingId] = useState(null);

  // ML suggestion state
  const [suggestion, setSuggestion] = useState(null);
  // Once the user picks (or is editing) a category, the model stops overriding it
  const categoryTouched = useRef(false);

  // CSV import state
  const [importFile, setImportFile] = useState(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [importError, setImportError] = useState("");
  const [fileInputKey, setFileInputKey] = useState(0); // changing this clears the file picker

  async function fetchTransactions() {
    setLoading(true);
    try {
      const res = await api.get("/transactions/");
      setTransactions(res.data);
    } catch (err) {
      setError("Failed to load transactions");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchTransactions();
  }, []);

  // Ask the ML model for a category half a second after the user stops typing
  useEffect(() => {
    const text = description.trim();

    // The model is trained on spending descriptions, so skip it for income
    if (type === "income") {
      setSuggestion(null);
      if (!categoryTouched.current) setCategory("Other");
      return;
    }

    if (text.length < 3) {
      setSuggestion(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await api.post("/ml/categorize", { description: text });
        if (cancelled) return;
        setSuggestion(res.data);
        if (res.data.confident && !categoryTouched.current) {
          setCategory(res.data.category);
        }
      } catch (err) {
        if (!cancelled) setSuggestion(null);
      }
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [description, type]);

  function handleCategoryChange(e) {
    categoryTouched.current = true;
    setCategory(e.target.value);
  }

  function resetForm() {
    setEditingId(null);
    setAmount("");
    setType("expense");
    setCategory(CATEGORIES[0]);
    setDescription("");
    setDate(today());
    setSuggestion(null);
    categoryTouched.current = false;
  }

  function handleEdit(t) {
    setError("");
    setEditingId(t.id);
    setAmount(String(t.amount));
    setType(t.type);
    setCategory(t.category);
    setDescription(t.description || "");
    setDate(t.date);
    setSuggestion(null);
    // Keep the saved category: the model should not overwrite it while editing
    categoryTouched.current = true;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    const payload = {
      amount: parseFloat(amount),
      type,
      category,
      description,
      date,
    };

    try {
      if (editingId) {
        await api.put(`/transactions/${editingId}`, payload);
      } else {
        await api.post("/transactions/", payload);
      }
      resetForm();
      fetchTransactions();
    } catch (err) {
      setError(editingId ? "Failed to update transaction" : "Failed to add transaction");
    }
  }

  async function handleDelete(id) {
    try {
      await api.delete(`/transactions/${id}`);
      if (editingId === id) resetForm();
      fetchTransactions();
    } catch (err) {
      setError("Failed to delete transaction");
    }
  }

  async function handleImport() {
    if (!importFile) return;
    setImporting(true);
    setImportError("");
    setImportResult(null);

    const formData = new FormData();
    formData.append("file", importFile);

    try {
      const res = await api.post("/transactions/import", formData);
      setImportResult(res.data);
      fetchTransactions();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setImportError(
        typeof detail === "string" ? detail : "Import failed. Please check the file and try again."
      );
    } finally {
      setImporting(false);
      setImportFile(null);
      setFileInputKey((k) => k + 1);
    }
  }

  function renderSuggestion() {
    if (!suggestion || !suggestion.category) return null;
    const percent = Math.round(suggestion.confidence * 100);

    if (suggestion.confident && category === suggestion.category) {
      return <span style={{ color: "#4f46e5" }}>✨ Auto-picked {suggestion.category} ({percent}% sure)</span>;
    }
    if (suggestion.confident) {
      return <span style={{ color: "#666" }}>Model suggested {suggestion.category} ({percent}% sure)</span>;
    }
    return <span style={{ color: "#999" }}>Not sure. Best guess: {suggestion.category} ({percent}%)</span>;
  }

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
      <h2 style={{ margin: "0 0 12px" }}>Transactions</h2>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "340px 1fr",
          gap: "16px",
          flex: 1,
          minHeight: 0,
        }}
      >
        {/* ---------- Left column: add/edit form + CSV import ---------- */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px", overflowY: "auto", minHeight: 0 }}>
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
              {isEditing ? "Editing transaction" : "Add transaction"}
            </p>

            <input
              type="number"
              min="0.01"
              step="0.01"
              placeholder="Amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              style={{ ...inputStyle, marginBottom: "8px" }}
            />

            <div style={{ display: "flex", gap: "8px", marginBottom: "8px" }}>
              <select value={type} onChange={(e) => setType(e.target.value)} style={{ ...inputStyle, flex: 1 }}>
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
              <select value={category} onChange={handleCategoryChange} style={{ ...inputStyle, flex: 1 }}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <input
              type="text"
              placeholder="Description (try 'momos at new road')"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={{ ...inputStyle, marginBottom: "4px" }}
            />
            <div style={{ fontSize: "12px", minHeight: "18px", marginBottom: "6px", textAlign: "left" }}>
              {renderSuggestion()}
            </div>

            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              style={{ ...inputStyle, marginBottom: "10px" }}
            />

            {error && <p style={{ color: "red", fontSize: "13px", marginBottom: "8px" }}>{error}</p>}

            <div style={{ display: "flex", gap: "8px" }}>
              <button type="submit" style={{ padding: "8px 16px", flex: 1 }}>
                {isEditing ? "Save Changes" : "Add Transaction"}
              </button>
              {isEditing && (
                <button type="button" onClick={resetForm} style={{ padding: "8px 16px" }}>
                  Cancel
                </button>
              )}
            </div>
          </form>

          {/* CSV import panel */}
          <div style={{ ...cardStyle, padding: "14px" }}>
            <p style={{ margin: "0 0 8px", fontWeight: 600 }}>Import from CSV</p>
            <input
              key={fileInputKey}
              type="file"
              accept=".csv"
              onChange={(e) => setImportFile(e.target.files[0] || null)}
              style={{ fontSize: "12px", width: "100%", marginBottom: "8px" }}
            />
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                onClick={handleImport}
                disabled={!importFile || importing}
                style={{ padding: "6px 14px", flex: 1 }}
              >
                {importing ? "Importing..." : "Import"}
              </button>
              <button type="button" onClick={downloadTemplate} style={{ padding: "6px 14px" }}>
                Template
              </button>
            </div>
            <p style={{ fontSize: "11px", color: "#666", marginTop: "6px", textAlign: "left" }}>
              Columns: date, description, amount (optional: type, category). Missing categories are filled in by the model.
            </p>

            {importError && (
              <p style={{ color: "red", fontSize: "12px", marginTop: "6px" }}>{importError}</p>
            )}

            {importResult && (
              <div style={{ marginTop: "6px", fontSize: "12px", textAlign: "left" }}>
                <p style={{ color: "#166534" }}>
                  Imported {importResult.imported} transaction{importResult.imported === 1 ? "" : "s"}
                  {importResult.skipped_duplicates > 0 &&
                    ` · ${importResult.skipped_duplicates} duplicate(s) skipped`}
                  {importResult.auto_categorized > 0 &&
                    ` · ${importResult.auto_categorized} categorized by the model`}
                  {importResult.defaulted_to_other > 0 &&
                    ` · ${importResult.defaulted_to_other} unsure, set to Other`}
                </p>
                {importResult.error_count > 0 && (
                  <div style={{ color: "#b91c1c", marginTop: "4px" }}>
                    <p>{importResult.error_count} row(s) skipped:</p>
                    <ul style={{ margin: "2px 0 0 16px", padding: 0 }}>
                      {importResult.errors.slice(0, 3).map((e) => (
                        <li key={e.row}>Row {e.row}: {e.reason}</li>
                      ))}
                    </ul>
                    {importResult.error_count > 3 && <p>...and {importResult.error_count - 3} more</p>}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ---------- Right column: the transaction list (scrolls inside its own panel) ---------- */}
        <div style={{ ...cardStyle, display: "flex", flexDirection: "column", minHeight: 0 }}>
          <div
            style={{
              padding: "12px 14px",
              borderBottom: "1px solid #e5e4e7",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
            }}
          >
            <strong>All transactions</strong>
            <span style={{ fontSize: "13px", color: "#666" }}>{transactions.length} total</span>
          </div>

          <div style={{ overflowY: "auto", flex: 1 }}>
            {loading ? (
              <p style={{ padding: "14px" }}>Loading...</p>
            ) : transactions.length === 0 ? (
              <p style={{ padding: "14px" }}>No transactions yet.</p>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "14px" }}>
                <thead>
                  <tr style={{ textAlign: "left" }}>
                    {["Date", "Category", "Description", "Amount", ""].map((h) => (
                      <th
                        key={h}
                        style={{
                          padding: "8px 12px",
                          position: "sticky",
                          top: 0,
                          background: "#f9fafb",
                          borderBottom: "1px solid #e5e4e7",
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((t) => (
                    <tr
                      key={t.id}
                      style={{
                        borderBottom: "1px solid #f0f0f2",
                        background: t.id === editingId ? "#eef2ff" : "transparent",
                      }}
                    >
                      <td style={{ padding: "7px 12px", whiteSpace: "nowrap" }}>{t.date}</td>
                      <td style={{ padding: "7px 12px" }}>{t.category}</td>
                      <td style={{ padding: "7px 12px" }}>{t.description || "-"}</td>
                      <td
                        style={{
                          padding: "7px 12px",
                          whiteSpace: "nowrap",
                          color: t.type === "income" ? "green" : "red",
                        }}
                      >
                        {t.type === "income" ? "+" : "-"}Rs. {Number(t.amount).toLocaleString()}
                      </td>
                      <td style={{ padding: "7px 12px", whiteSpace: "nowrap" }}>
                        <button onClick={() => handleEdit(t)} style={{ padding: "3px 9px", marginRight: "6px" }}>
                          Edit
                        </button>
                        <button onClick={() => handleDelete(t.id)} style={{ padding: "3px 9px" }}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default Transactions;