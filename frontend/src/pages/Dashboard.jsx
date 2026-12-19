import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
  CartesianGrid,
} from "recharts";
import api from "../api/axios";
import { formatMoney, compactMoney } from "../utils/format";
import "../styles/app.js";

// Chart colors (the same values as in app.css)
const MUTED = "#66707d";
const RULE = "#dde3df";
const BLUE = "#284b9a";
const GREEN = "#187a3c";
const RED = "#b42318";
const GREY = "#c9d0cc";

const AXIS_TICK = { fontSize: 12, fill: MUTED };
const TOOLTIP_STYLE = { border: `1px solid ${RULE}`, borderRadius: 8, fontSize: 13, boxShadow: "none" };
const CURSOR = { fill: "rgba(28, 36, 48, 0.05)" };
const PERIOD_SELECT_STYLE = { width: "auto", padding: "4px 8px", fontSize: 13 };

// "2026-12" -> "December 2026"
function monthLabel(ym) {
  const [y, m] = ym.split("-");
  return new Date(Number(y), Number(m) - 1).toLocaleString("en-US", { month: "long", year: "numeric" });
}

// "2026-12" -> "Dec ’26"
function monthShort(ym) {
  const [y, m] = ym.split("-");
  const name = new Date(Number(y), Number(m) - 1).toLocaleString("en-US", { month: "short" });
  return `${name} ’${y.slice(2)}`;
}

// The current month as "2026-12", using the computer's own date
function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function Dashboard() {
  const [transactions, setTransactions] = useState([]);
  const [forecast, setForecast] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  // Which period the "Spending by category" panel shows: "all" or a month like "2026-12"
  const [period, setPeriod] = useState("all");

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
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="app-shell">
        <div className="app-page">
          <h1 className="sr-only">Dashboard</h1>
          <p className="empty">Loading...</p>
        </div>
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div className="app-shell">
        <div className="app-page">
          <h1 className="sr-only">Dashboard</h1>
          <p className="empty">Couldn't load your data. Check that the backend is running and refresh the page.</p>
        </div>
      </div>
    );
  }

  const thisMonth = currentMonthKey();

  // ---- Totals (all time) ----
  const income = transactions.filter((t) => t.type === "income").reduce((sum, t) => sum + t.amount, 0);
  const expense = transactions.filter((t) => t.type === "expense").reduce((sum, t) => sum + t.amount, 0);
  const balance = income - expense;

  // ---- Spending by category for the chosen period, biggest first ----
  const expenses = transactions.filter((t) => t.type === "expense");
  // Earlier months that have spending, newest first (the current month has its own "This month" option)
  const earlierMonths = [...new Set(expenses.map((t) => t.date.slice(0, 7)))]
    .filter((m) => m !== thisMonth)
    .sort()
    .reverse();
  const periodExpenses =
    period === "all" ? expenses : expenses.filter((t) => t.date.slice(0, 7) === period);
  const periodTotal = periodExpenses.reduce((sum, t) => sum + t.amount, 0);

  const byCategory = {};
  periodExpenses.forEach((t) => {
    byCategory[t.category] = (byCategory[t.category] || 0) + t.amount;
  });
  const categoryRows = Object.entries(byCategory)
    .map(([name, value]) => ({
      name,
      value,
      share: periodTotal > 0 ? Math.round((value / periodTotal) * 100) : 0,
    }))
    .sort((a, b) => b.value - a.value);
  const biggest = categoryRows.length ? categoryRows[0].value : 0;

  let noSpendingText = "No expenses yet.";
  if (period === thisMonth) noSpendingText = "No expenses yet this month.";
  else if (period !== "all") noSpendingText = `No expenses in ${monthLabel(period)}.`;

  // ---- Money in and out by month ----
  const byMonth = {};
  transactions.forEach((t) => {
    const month = t.date.slice(0, 7);
    if (!byMonth[month]) byMonth[month] = { month, label: monthShort(month), income: 0, expense: 0 };
    byMonth[month][t.type] += t.amount;
  });
  const monthRows = Object.values(byMonth).sort((a, b) => a.month.localeCompare(b.month));

  // ---- Forecast ----
  const forecastReady = forecast && forecast.ready;

  return (
    <div className="app-shell">
      <div className="app-page">
        <h1 className="sr-only">Dashboard</h1>

        <section className="statement" aria-label="Totals">
          <div className="stat">
            <div className="stat-label">Total balance</div>
            <div className={`stat-value ${balance < 0 ? "out" : ""}`}>{formatMoney(balance)}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Total money in</div>
            <div className="stat-value in">{formatMoney(income)}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Total money out</div>
            <div className="stat-value out">{formatMoney(expense)}</div>
          </div>
          <div className="stat">
            <div className="stat-label">
              {forecastReady ? `Forecast for ${monthLabel(forecast.forecast_month)}` : "Forecast for next month"}
            </div>
            {forecastReady ? (
              <div className="stat-value accent">{formatMoney(forecast.total_forecast)}</div>
            ) : (
              <div className="stat-note">Needs 3 complete months of data</div>
            )}
          </div>
        </section>

        {transactions.length === 0 ? (
          <section className="panel">
            <p className="empty">
              No transactions yet. <Link to="/transactions">Add your first one</Link> to see your charts here.
            </p>
          </section>
        ) : (
          <div className="dash-grid">
            {/* Panel 1: spending by category, for all time or one month */}
            <section className="panel">
              <div className="panel-head">
                <h2>Spending by category</h2>
                <select
                  className="control"
                  style={PERIOD_SELECT_STYLE}
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  aria-label="Choose a period"
                >
                  <option value="all">All time</option>
                  <option value={thisMonth}>This month</option>
                  {earlierMonths.map((m) => (
                    <option key={m} value={m}>
                      {monthLabel(m)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="panel-body">
                {categoryRows.length === 0 ? (
                  <p className="empty">{noSpendingText}</p>
                ) : (
                  <ul className="rank">
                    {categoryRows.map((row) => (
                      <li key={row.name}>
                        <div className="rank-line">
                          <span>
                            {row.name}
                            <span className="rank-share">{row.share}%</span>
                          </span>
                          <span className="rank-amount">{formatMoney(row.value)}</span>
                        </div>
                        <div className="rank-bar">
                          <span style={{ width: `${(row.value / biggest) * 100}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {/* Panel 2: money in and out by month */}
            <section className="panel">
              <div className="panel-head">
                <h2>Money in and out by month</h2>
              </div>
              <div className="chart-box" style={{ marginBottom: 10 }}>
                <div className="chart-fill">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthRows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
                      <CartesianGrid vertical={false} stroke={RULE} />
                      <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: RULE }} />
                      <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={compactMoney} width={44} />
                      <Tooltip formatter={(v) => formatMoney(v)} cursor={CURSOR} contentStyle={TOOLTIP_STYLE} />
                      <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="income" name="Money in" fill={GREEN} radius={[3, 3, 0, 0]} maxBarSize={26} />
                      <Bar dataKey="expense" name="Money out" fill={RED} radius={[3, 3, 0, 0]} maxBarSize={26} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            {/* Panel 3: forecast by category */}
            <section className="panel">
              <div className="panel-head">
                <h2>Forecast by category</h2>
                {forecastReady && <span className="panel-meta">{monthLabel(forecast.forecast_month)}</span>}
              </div>
              {forecastReady ? (
                <div className="chart-box" style={{ marginBottom: 10 }}>
                  <div className="chart-fill">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        layout="vertical"
                        data={forecast.categories}
                        margin={{ top: 4, right: 12, left: 0, bottom: 0 }}
                        barGap={2}
                        barCategoryGap="22%"
                      >
                        <CartesianGrid horizontal={false} stroke={RULE} />
                        <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={compactMoney} />
                        <YAxis
                          type="category"
                          dataKey="category"
                          width={92}
                          interval={0}
                          tick={AXIS_TICK}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip formatter={(v) => formatMoney(v)} cursor={CURSOR} contentStyle={TOOLTIP_STYLE} />
                        <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="last_month" name="Last month" fill={GREY} radius={[0, 3, 3, 0]} maxBarSize={10} />
                        <Bar dataKey="forecast" name="Forecast" fill={BLUE} radius={[0, 3, 3, 0]} maxBarSize={10} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              ) : (
                <p className="empty">
                  {forecast && forecast.months_needed
                    ? `The forecast needs ${forecast.months_needed} complete months of transactions. You have ${forecast.months_available} so far.`
                    : "The forecast isn't available right now."}
                </p>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

export default Dashboard;