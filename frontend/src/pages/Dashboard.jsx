import { useState, useEffect } from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend, CartesianGrid,
} from "recharts";
import api from "../api/axios";

const COLORS = ["#4f46e5", "#06b6d4", "#f59e0b", "#ef4444", "#10b981", "#8b5cf6", "#ec4899"];

const cardStyle = {
  padding: "12px 16px",
  border: "1px solid #e5e4e7",
  borderRadius: "8px",
  background: "#fff",
};

const money = (v) => `Rs. ${Number(v).toLocaleString()}`;
const thousands = (v) => (v >= 1000 ? `${v / 1000}k` : v);

// "2026-12" -> "December 2026"
function monthLabel(ym) {
  const [y, m] = ym.split("-");
  return new Date(Number(y), Number(m) - 1).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
  });
}

function Dashboard() {
  const [transactions, setTransactions] = useState([]);
  const [forecast, setForecast] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get("/transactions/"),
      // If the forecast fails, the rest of the dashboard should still work
      api.get("/ml/forecast").catch(() => null),
    ])
      .then(([txRes, fcRes]) => {
        setTransactions(txRes.data);
        setForecast(fcRes ? fcRes.data : null);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div style={{ padding: "40px" }}>Loading...</div>;

  const totalIncome = transactions
    .filter((t) => t.type === "income")
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpense = transactions
    .filter((t) => t.type === "expense")
    .reduce((sum, t) => sum + t.amount, 0);

  const balance = totalIncome - totalExpense;

  // Expenses grouped by category (pie chart)
  const categoryTotals = {};
  transactions
    .filter((t) => t.type === "expense")
    .forEach((t) => {
      categoryTotals[t.category] = (categoryTotals[t.category] || 0) + t.amount;
    });
  const pieData = Object.entries(categoryTotals).map(([name, value]) => ({ name, value }));

  // Income vs expense grouped by month (bar chart)
  const monthlyTotals = {};
  transactions.forEach((t) => {
    const month = t.date.slice(0, 7);
    if (!monthlyTotals[month]) monthlyTotals[month] = { month, income: 0, expense: 0 };
    monthlyTotals[month][t.type] += t.amount;
  });
  const barData = Object.values(monthlyTotals).sort((a, b) => a.month.localeCompare(b.month));

  const forecastReady = forecast && forecast.ready;
  const errorPct = forecastReady ? forecast.backtest?.[forecast.method]?.error_pct : null;

  return (
    <div style={{ maxWidth: "1200px", margin: "0 auto", padding: "16px 20px" }}>
      <h2 style={{ margin: "0 0 12px" }}>Dashboard</h2>

      {/* Summary cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "12px",
          marginBottom: "16px",
        }}
      >
        <div style={cardStyle}>
          <p style={{ color: "#666", fontSize: "13px" }}>Balance</p>
          <h3 style={{ margin: "2px 0 0", color: balance >= 0 ? "green" : "red" }}>
            Rs. {balance.toFixed(2)}
          </h3>
        </div>
        <div style={cardStyle}>
          <p style={{ color: "#666", fontSize: "13px" }}>Total Income</p>
          <h3 style={{ margin: "2px 0 0", color: "green" }}>Rs. {totalIncome.toFixed(2)}</h3>
        </div>
        <div style={cardStyle}>
          <p style={{ color: "#666", fontSize: "13px" }}>Total Expense</p>
          <h3 style={{ margin: "2px 0 0", color: "red" }}>Rs. {totalExpense.toFixed(2)}</h3>
        </div>
        <div style={{ ...cardStyle, borderColor: "#c7d2fe", background: "#eef2ff" }}>
          <p style={{ color: "#4338ca", fontSize: "13px" }}>
            {forecastReady ? `Forecast spend · ${monthLabel(forecast.forecast_month)}` : "Forecast spend"}
          </p>
          {forecastReady ? (
            <h3 style={{ margin: "2px 0 0", color: "#4338ca" }}>{money(forecast.total_forecast)}</h3>
          ) : (
            <p style={{ margin: "6px 0 0", fontSize: "13px", color: "#666" }}>Not enough history yet</p>
          )}
        </div>
      </div>

      {transactions.length === 0 ? (
        <p>No transactions yet. Add some to see your charts here.</p>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            gap: "12px",
          }}
        >
          {/* Panel 1: spending by category */}
          <div style={cardStyle}>
            <h4 style={{ margin: "0 0 4px", fontSize: "15px" }}>Spending by Category</h4>
            <ResponsiveContainer width="100%" height={210}>
              <PieChart>
                <Pie data={pieData} dataKey="value" nameKey="name" outerRadius={65}>
                  {pieData.map((_, index) => (
                    <Cell key={index} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={money} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          {/* Panel 2: income vs expense by month */}
          <div style={cardStyle}>
            <h4 style={{ margin: "0 0 4px", fontSize: "15px" }}>Income vs Expense by Month</h4>
            <ResponsiveContainer width="100%" height={210}>
              <BarChart data={barData}>
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={thousands} />
                <Tooltip formatter={money} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="income" fill="#10b981" />
                <Bar dataKey="expense" fill="#ef4444" />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Panel 3: forecast by category */}
          <div style={cardStyle}>
            <h4 style={{ margin: "0 0 4px", fontSize: "15px" }}>Forecast by Category</h4>
            {forecastReady ? (
              <>
                <ResponsiveContainer width="100%" height={190}>
                  <BarChart layout="vertical" data={forecast.categories} margin={{ left: 0, right: 10 }}>
                    <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                    <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={thousands} />
                    <YAxis type="category" dataKey="category" width={90} interval={0} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={money} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="last_month" name="Last month" fill="#d1d5db" />
                    <Bar dataKey="forecast" name="Forecast" fill="#4f46e5" />
                  </BarChart>
                </ResponsiveContainer>
                <p style={{ fontSize: "12px", color: "#666" }}>
                  Method: {forecast.method_label}
                  {errorPct != null && ` · typical past error ≈ ${errorPct}%`}
                </p>
              </>
            ) : (
              <p style={{ fontSize: "14px", color: "#666", marginTop: "20px" }}>
                {forecast && forecast.months_needed
                  ? `The forecast needs ${forecast.months_needed} complete months of transactions. You have ${forecast.months_available} so far.`
                  : "Forecast unavailable right now."}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default Dashboard;