import React, { useEffect, useState } from "react";
import API from "./api";
import "./App.css"; // make sure CSS is used

function Display() {
  const [current, setCurrent] = useState("--");
  const [waiting, setWaiting] = useState([]);
  const [called, setCalled] = useState([]);

  const fetchStatus = async () => {
    try {
      const res = await API.get("/api/status");
      setCurrent(res.data.current || "--");
      setWaiting(res.data.waiting || []);
      setCalled(res.data.called || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 2000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="dashboard">

      {/* ✅ SIDEBAR */}
      <div className="sidebar">
        <h2>🎫 Smart Queue</h2>
        <p>📍 Branch: Main</p>
        <p>🧾 Counter: 02</p>
        <hr />

        <div className="menu">
          <p>📊 Dashboard</p>
          <p>📜 History</p>
          <p>⚙️ Settings</p>
        </div>
      </div>

      {/* ✅ MAIN */}
      <div className="main">

        <h2 className="title">Dashboard Overview</h2>

        {/* ✅ STAT CARDS */}
        <div className="card-grid">

          <div className="card green">
            <h1>{current}</h1>
            <span>Current</span>
          </div>

          <div className="card red">
            <h1>{waiting.length}</h1>
            <span>Waiting</span>
          </div>

          <div className="card blue">
            <h1>{called.length}</h1>
            <span>Called</span>
          </div>

          <div className="card purple">
            <h1>{waiting.length + called.length}</h1>
            <span>Total</span>
          </div>

        </div>

        {/* ✅ SERVICES */}
        <div className="section">
          <h3>Services</h3>

          <div className="service-grid">
            <div className="service orange">Cash Deposit</div>
            <div className="service navy">ATM</div>
            <div className="service green2">Check Submit</div>
            <div className="service pink">Other</div>
          </div>
        </div>

        {/* ✅ CALLED TOKENS */}
        <div className="section">
          <h3>Called Tokens</h3>

          {called.length === 0 ? (
            <p className="empty">No tokens yet</p>
          ) : (
            <ul className="token-list">
              {called.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          )}
        </div>

      </div>
    </div>
  );
}

export default Display;