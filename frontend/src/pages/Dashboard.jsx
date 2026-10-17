import { useState, useEffect } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from "recharts";
import api from "../api/axios";

const COLORS = ["#4f46e5", "#06b6d4", "#f59e0b", "#ef4444", "#10b981", "#8b5cf6", "#ec4899"];

function Dashboard() {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get("/transactions/")
      .then((res) => setTransactions(res.data))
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

  // Group expenses by category for the pie chart
  const categoryTotals = {};
  transactions
    .filter((t) => t.type === "expense")
    .forEach((t) => {
      categoryTotals[t.category] = (categoryTotals[t.category] || 0) + t.amount;
    });
  const pieData = Object.entries(categoryTotals).map(([name, value]) => ({ name, value }));

  // Group by month for the bar chart (income vs expense)
  const monthlyTotals = {};
  transactions.forEach((t) => {
    const month = t.date.slice(0, 7); // "2026-09"
    if (!monthlyTotals[month]) monthlyTotals[month] = { month, income: 0, expense: 0 };
    monthlyTotals[month][t.type] += t.amount;
  });
  const barData = Object.values(monthlyTotals).sort((a, b) => a.month.localeCompare(b.month));

  return (
    <div style={{ maxWidth: "900px", margin: "40px auto", padding: "20px" }}>
      <h2>Dashboard</h2>

      <div style={{ display: "flex", gap: "16px", marginBottom: "30px" }}>
        <div style={{ flex: 1, padding: "16px", border: "1px solid #ddd", borderRadius: "8px" }}>
          <p style={{ margin: 0, color: "#666" }}>Balance</p>
          <h3 style={{ margin: "4px 0", color: balance >= 0 ? "green" : "red" }}>
            Rs. {balance.toFixed(2)}
          </h3>
        </div>
        <div style={{ flex: 1, padding: "16px", border: "1px solid #ddd", borderRadius: "8px" }}>
          <p style={{ margin: 0, color: "#666" }}>Total Income</p>
          <h3 style={{ margin: "4px 0", color: "green" }}>Rs. {totalIncome.toFixed(2)}</h3>
        </div>
        <div style={{ flex: 1, padding: "16px", border: "1px solid #ddd", borderRadius: "8px" }}>
          <p style={{ margin: 0, color: "#666" }}>Total Expense</p>
          <h3 style={{ margin: "4px 0", color: "red" }}>Rs. {totalExpense.toFixed(2)}</h3>
        </div>
      </div>

      {transactions.length === 0 ? (
        <p>No transactions yet — add some to see your charts here.</p>
      ) : (
        <div style={{ display: "flex", gap: "20px", flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: "350px" }}>
            <h4>Spending by Category</h4>
            <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Pie data={pieData} dataKey="value" nameKey="name" outerRadius={90} label>
                  {pieData.map((_, index) => (
                    <Cell key={index} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div style={{ flex: 1, minWidth: "350px" }}>
            <h4>Income vs Expense by Month</h4>
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={barData}>
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Bar dataKey="income" fill="#10b981" />
                <Bar dataKey="expense" fill="#ef4444" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}

export default Dashboard;