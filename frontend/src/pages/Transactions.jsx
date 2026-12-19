import { useState, useEffect, useRef } from "react";
import api from "../api/axios";
import { formatMoney, formatDate } from "../utils/format";
import "../styles/app.js";

const CATEGORIES = ["Food", "Rent", "Transport", "Shopping", "Entertainment", "Utilities", "Other"];

const today = () => new Date().toISOString().split("T")[0];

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
      return <span className="accent">Auto-picked {suggestion.category} ({percent}% sure)</span>;
    }
    if (suggestion.confident) {
      return <span>Model suggested {suggestion.category} ({percent}% sure)</span>;
    }
    return <span>Not sure. Best guess: {suggestion.category} ({percent}%)</span>;
  }

  const isEditing = editingId !== null;

  return (
    <div className="app-shell">
      <div className="app-page">
        <h1 className="sr-only">Transactions</h1>

        <div className="split">
          {/* ---------- Left: add / edit form and CSV import ---------- */}
          <div className="side">
            <form onSubmit={handleSubmit} className={`panel form-panel ${isEditing ? "editing" : ""}`}>
              <h2>{isEditing ? "Editing transaction" : "Add transaction"}</h2>

              <div className="form-row">
                <div className="field">
                  <label htmlFor="tx-amount">Amount</label>
                  <input
                    id="tx-amount"
                    className="control"
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="tx-date">Date</label>
                  <input
                    id="tx-date"
                    className="control"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="field">
                  <label htmlFor="tx-type">Type</label>
                  <select id="tx-type" className="control" value={type} onChange={(e) => setType(e.target.value)}>
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="tx-category">Category</label>
                  <select
                    id="tx-category"
                    className="control"
                    value={category}
                    onChange={handleCategoryChange}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="tx-description">Description</label>
                <input
                  id="tx-description"
                  className="control"
                  type="text"
                  placeholder="e.g. momos at new road"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
                <div className="hint-line">{renderSuggestion()}</div>
              </div>

              {error && <p className="form-error">{error}</p>}

              <div className="form-actions">
                <button type="submit" className="btn btn-primary">
                  {isEditing ? "Save changes" : "Add transaction"}
                </button>
                {isEditing && (
                  <button type="button" className="btn" onClick={resetForm}>
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <details className="import">
              <summary>Import from CSV</summary>
              <div className="import-body">
                <input
                  key={fileInputKey}
                  type="file"
                  accept=".csv"
                  onChange={(e) => setImportFile(e.target.files[0] || null)}
                />
                <div className="form-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleImport}
                    disabled={!importFile || importing}
                  >
                    {importing ? "Importing..." : "Import"}
                  </button>
                  <button type="button" className="btn" onClick={downloadTemplate}>
                    Template
                  </button>
                </div>
                <p className="help">
                  Columns: date, description, amount. Optional: type, category. Missing categories are filled in
                  by the model.
                </p>

                {importError && <p className="form-error" style={{ marginTop: 8 }}>{importError}</p>}

                {importResult && (
                  <div className="import-result">
                    <p className="ok">
                      Imported {importResult.imported} transaction{importResult.imported === 1 ? "" : "s"}.
                      {importResult.skipped_duplicates > 0 &&
                        ` ${importResult.skipped_duplicates} duplicate(s) skipped.`}
                      {importResult.auto_categorized > 0 &&
                        ` ${importResult.auto_categorized} categorized by the model.`}
                      {importResult.defaulted_to_other > 0 &&
                        ` ${importResult.defaulted_to_other} unsure, set to Other.`}
                    </p>
                    {importResult.error_count > 0 && (
                      <div className="bad">
                        <p>{importResult.error_count} row(s) skipped:</p>
                        <ul>
                          {importResult.errors.slice(0, 3).map((e) => (
                            <li key={e.row}>
                              Row {e.row}: {e.reason}
                            </li>
                          ))}
                        </ul>
                        {importResult.error_count > 3 && <p>...and {importResult.error_count - 3} more</p>}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </details>
          </div>

          {/* ---------- Right: the ledger ---------- */}
          <section className="panel">
            <div className="panel-head">
              <h2>All transactions</h2>
              <span className="panel-meta">{transactions.length} total</span>
            </div>

            <div className="table-scroll">
              {loading ? (
                <p className="empty">Loading...</p>
              ) : transactions.length === 0 ? (
                <p className="empty">No transactions yet. Add your first one on the left.</p>
              ) : (
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Description</th>
                      <th>Category</th>
                      <th className="num">Money in</th>
                      <th className="num">Money out</th>
                      <th>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((t) => (
                      <tr key={t.id} className={t.id === editingId ? "editing" : ""}>
                        <td className="nowrap">{formatDate(t.date)}</td>
                        <td className="desc" title={t.description || ""}>
                          {t.description || <span className="muted">No description</span>}
                        </td>
                        <td>{t.category}</td>
                        <td className="num in">{t.type === "income" ? formatMoney(t.amount) : ""}</td>
                        <td className="num out">{t.type === "expense" ? formatMoney(t.amount) : ""}</td>
                        <td className="row-actions">
                          <button type="button" className="btn-quiet" onClick={() => handleEdit(t)}>
                            Edit
                          </button>
                          <button type="button" className="btn-quiet danger" onClick={() => handleDelete(t.id)}>
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default Transactions;