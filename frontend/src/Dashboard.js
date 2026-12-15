import React, { useEffect, useState } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Tooltip,
} from "chart.js";
import { Bar } from "react-chartjs-2";
import API from "./api";
import "./Dashboard.css";

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip);

/* ==========================================================
   ADMIN DASHBOARD  —  http://localhost:3000/dashboard
   Customers served overall and by each operator.
========================================================== */

const BLUE = "#0d47c9";

const RANGES = [
  { key: "today", label: "Today" },
  { key: "week", label: "Last 7 days" },
  { key: "all", label: "All time" },
];

function fmtDuration(sec) {
  if (sec === null || sec === undefined) return "—";
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return s ? `${m}m ${s}s` : `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function fmtTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtDateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) +
    " " + fmtTime(value);
}

/* Fill in empty hours/days so the chart has no gaps */
function buildTrend(range, trend) {
  if (range === "today") {
    const map = {};
    trend.forEach((t) => (map[Number(t.bucket)] = t.served));
    const hours = trend.map((t) => Number(t.bucket));
    const start = Math.min(8, ...hours);
    const end = Math.max(new Date().getHours(), 17, ...hours);
    const labels = [];
    const values = [];
    for (let h = start; h <= end; h++) {
      labels.push(`${String(h).padStart(2, "0")}:00`);
      values.push(map[h] || 0);
    }
    return { labels, values };
  }

  const key = (v) => String(v).slice(0, 10);
  const map = {};
  trend.forEach((t) => (map[key(t.bucket)] = t.served));

  if (range === "week") {
    const labels = [];
    const values = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const k = d.toISOString().slice(0, 10);
      labels.push(d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" }));
      values.push(map[k] || 0);
    }
    return { labels, values };
  }

  return {
    labels: trend.map((t) =>
      new Date(key(t.bucket)).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
    ),
    values: trend.map((t) => t.served),
  };
}

const chartOptions = (horizontal, tooltipLabel) => ({
  indexAxis: horizontal ? "y" : "x",
  responsive: true,
  maintainAspectRatio: false,
  animation: { duration: 300 },
  plugins: {
    legend: { display: false },
    tooltip: {
      backgroundColor: "#0a2a6b",
      padding: 10,
      displayColors: false,
      callbacks: { label: (ctx) => `${ctx.raw} ${tooltipLabel}` },
    },
  },
  scales: {
    [horizontal ? "x" : "y"]: {
      beginAtZero: true,
      ticks: { precision: 0, color: "#6b7a99" },
      grid: { color: "#e8edf6" },
      border: { display: false },
    },
    [horizontal ? "y" : "x"]: {
      ticks: { color: "#33415c", font: { weight: 600 } },
      grid: { display: false },
      border: { color: "#cfd8ea" },
    },
  },
});

function Dashboard({ user, onLogout }) {
  const [range, setRange] = useState("today");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState(null);

  useEffect(() => {
    let alive = true;

    const load = async () => {
      try {
        const res = await API.get("/api/dashboard", { params: { range } });
        if (!alive) return;
        setData(res.data);
        setError("");
        setUpdated(new Date());
      } catch (err) {
        console.error(err);
        if (alive) setError("Could not load dashboard data. Is the backend running?");
      }
    };

    load();
    const interval = setInterval(load, 10000);
    return () => {
      alive = false;
      clearInterval(interval);
    };
  }, [range]);

  const t = data?.totals;
  const ops = data?.operators || [];
  const trend = data ? buildTrend(range, data.trend) : { labels: [], values: [] };
  const rangeLabel = RANGES.find((r) => r.key === range).label.toLowerCase();

  const opChart = {
    labels: ops.map((o) => o.operator),
    datasets: [
      {
        data: ops.map((o) => o.served),
        backgroundColor: BLUE,
        borderRadius: 4,
        maxBarThickness: 28,
      },
    ],
  };

  const trendChart = {
    labels: trend.labels,
    datasets: [
      {
        data: trend.values,
        backgroundColor: BLUE,
        borderRadius: 4,
        maxBarThickness: 32,
      },
    ],
  };

  const tiles = t
    ? [
        { label: "Customers served", value: t.served, main: true },
        { label: "Tokens issued", value: t.issued },
        { label: "Printed at kiosk", value: t.issuedKiosk ?? 0 },
        { label: "Issued by staff", value: t.issuedCounter ?? 0 },
        { label: "Joined by phone (QR)", value: t.issuedMobile ?? 0 },
        { label: "Waiting now", value: t.waiting },
        { label: "Being served now", value: t.serving },
        { label: "Skipped", value: t.skipped },
        { label: "Avg waiting time", value: fmtDuration(t.avgWaitSec) },
        { label: "Avg service time", value: fmtDuration(t.avgServiceSec) },
      ]
    : [];

  return (
    <div className="db-page">
      {/* ================= HEADER ================= */}
      <header className="db-header">
        <div className="db-brand">
          <div className="db-logo">SQ</div>
          <div>
            <div className="db-title">ADMIN DASHBOARD</div>
            <div className="db-subtitle">
              Smart Queue System · signed in as <b>{user.username}</b>
            </div>
          </div>
        </div>

        <div className="db-header-actions">
          <a className="db-link" href="/">← Back to Admin</a>
          <a className="db-link" href="/display" target="_blank" rel="noreferrer">
            Customer Display ↗
          </a>
          <button className="db-logout" onClick={onLogout}>Logout</button>
        </div>
      </header>

      <div className="db-body">
        {/* ================= FILTER ROW ================= */}
        <div className="db-filter-row">
          <div className="db-segment" role="tablist">
            {RANGES.map((r) => (
              <button
                key={r.key}
                className={range === r.key ? "db-seg active" : "db-seg"}
                onClick={() => setRange(r.key)}
              >
                {r.label}
              </button>
            ))}
          </div>
          <div className="db-updated">
            {updated ? `Updated ${fmtTime(updated)} · refreshes every 10s` : "Loading…"}
          </div>
        </div>

        {error && <div className="db-error">{error}</div>}

        {/* ================= KPI TILES ================= */}
        <div className="db-tiles">
          {tiles.map((tile) => (
            <div key={tile.label} className={tile.main ? "db-tile db-tile-main" : "db-tile"}>
              <div className="db-tile-value">{tile.value}</div>
              <div className="db-tile-label">{tile.label}</div>
            </div>
          ))}
        </div>

        {/* ================= CHARTS ================= */}
        <div className="db-grid-2">
          <div className="db-card">
            <div className="db-card-title">Customers served per operator</div>
            <div className="db-card-sub">{rangeLabel}</div>
            <div className="db-chart" style={{ height: Math.max(180, ops.length * 46) }}>
              {ops.length ? (
                <Bar data={opChart} options={chartOptions(true, "customers served")} />
              ) : (
                <div className="db-empty">No operators yet</div>
              )}
            </div>
          </div>

          <div className="db-card">
            <div className="db-card-title">
              Customers served {range === "today" ? "by hour" : "by day"}
            </div>
            <div className="db-card-sub">{rangeLabel}</div>
            <div className="db-chart" style={{ height: 240 }}>
              {trend.labels.length ? (
                <Bar data={trendChart} options={chartOptions(false, "customers served")} />
              ) : (
                <div className="db-empty">No customers served yet</div>
              )}
            </div>
          </div>
        </div>

        {/* ================= OPERATOR TABLE ================= */}
        <div className="db-card">
          <div className="db-card-title">Operator performance</div>
          <div className="db-card-sub">{rangeLabel}</div>
          <div className="db-table-wrap">
            <table className="db-table">
              <thead>
                <tr>
                  <th>Operator</th>
                  <th className="num">Served</th>
                  <th className="num">Skipped</th>
                  <th className="num">Avg service time</th>
                  <th>Serving now</th>
                  <th>Last served</th>
                </tr>
              </thead>
              <tbody>
                {ops.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="db-empty-cell">No operators yet</td>
                  </tr>
                ) : (
                  ops.map((o) => (
                    <tr key={o.operator}>
                      <td className="db-strong">{o.operator}</td>
                      <td className="num db-strong">{o.served}</td>
                      <td className="num">{o.skipped}</td>
                      <td className="num">{fmtDuration(o.avgServiceSec)}</td>
                      <td>
                        {o.servingNow ? (
                          <span className="db-badge">
                            {o.servingNow} · Counter {o.counter || "-"}
                          </span>
                        ) : (
                          <span className="db-muted">Idle</span>
                        )}
                      </td>
                      <td className="db-muted">{fmtDateTime(o.lastServed)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* ================= RECENT ================= */}
        <div className="db-card">
          <div className="db-card-title">Recently completed</div>
          <div className="db-card-sub">last 10 customers, {rangeLabel}</div>
          <div className="db-table-wrap">
            <table className="db-table">
              <thead>
                <tr>
                  <th>Token</th>
                  <th>Operator</th>
                  <th>Counter</th>
                  <th className="num">Service time</th>
                  <th>Completed</th>
                </tr>
              </thead>
              <tbody>
                {!data || data.recent.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="db-empty-cell">No customers served yet</td>
                  </tr>
                ) : (
                  data.recent.map((r, i) => (
                    <tr key={r.token_number + i}>
                      <td className="db-strong">{r.token_number}</td>
                      <td>{r.served_by || <span className="db-muted">Unassigned</span>}</td>
                      <td>{r.counter_no || "—"}</td>
                      <td className="num">{fmtDuration(r.durationSec)}</td>
                      <td className="db-muted">{fmtDateTime(r.completed_at)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <footer className="db-footer">
          © 2026 Smart Queue System | Developed by Momodou Lamin Manneh
        </footer>
      </div>
    </div>
  );
}

export default Dashboard;
