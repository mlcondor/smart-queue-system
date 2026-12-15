import React, { useEffect, useState } from "react";
import API from "./api";
import "./Display.css";

/* ==========================================================
   OPERATOR CONSOLE
   What an operator sees after logging in.
   Same look as the public queue display, plus controls.
========================================================== */

function speakToken(token, counter) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const msg = new SpeechSynthesisUtterance(
    `Token ${token}, please proceed to counter ${counter}`
  );
  msg.lang = "en-GB";
  window.speechSynthesis.speak(msg);
}

function loadCounter() {
  try {
    return localStorage.getItem("counter") || "1";
  } catch {
    return "1";
  }
}

function OperatorConsole({ user, onLogout }) {
  const [counter, setCounter] = useState(loadCounter);
  const [mine, setMine] = useState(null);
  const [waiting, setWaiting] = useState([]);
  const [others, setOthers] = useState([]);
  const [servedToday, setServedToday] = useState(0);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Ready. Press CALL NEXT to serve the first customer.");
  const [now, setNow] = useState(new Date());

  /* ---------- Status polling ---------- */
  const fetchStatus = async () => {
    try {
      const res = await API.get("/api/status", {
        params: { operator: user.username },
      });
      setMine(res.data.mine || null);
      setWaiting(res.data.waiting || []);
      setServedToday(res.data.myServedToday || 0);
      setOthers((res.data.serving || []).filter((s) => s.operator !== user.username));
      setOnline(true);
    } catch (err) {
      console.error(err);
      setOnline(false);
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 2000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const changeCounter = (value) => {
    setCounter(value);
    try {
      localStorage.setItem("counter", value);
    } catch {
      /* ignore */
    }
  };

  /* ---------- Actions ---------- */
  const run = async (url, pickToken, doneText, emptyText) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await API.post(url, { operator: user.username, counter });
      const token = pickToken(res.data);
      if (token) {
        setMine(token);
        speakToken(token, counter);
        setMessage(doneText(token));
      } else {
        setMine(null);
        setMessage(res.data.message || emptyText);
      }
      fetchStatus();
    } catch (err) {
      console.error(err);
      setMessage("Could not reach the server. Is the backend running?");
    } finally {
      setBusy(false);
    }
  };

  const callNext = () =>
    run("/api/tokens/next", (d) => d.current, (t) => `Called ${t} to counter ${counter}.`, "No customers waiting.");

  const skip = () =>
    run("/api/tokens/skip", (d) => d.current, (t) => `Skipped. Now calling ${t}.`, "Skipped. No more customers waiting.");

  const recall = () =>
    run("/api/tokens/recall", (d) => d.token, (t) => `Recalled ${t}.`, "There are no skipped tokens to recall.");

  const complete = () =>
    run("/api/tokens/complete", (d) => d.next, (t) => `Service completed. Now calling ${t}.`, "Service completed. No more customers waiting.");

  const issueToken = async () => {
    try {
      const res = await API.post("/api/tokens", { source: "counter" });
      setMessage(`New token issued: ${res.data.token}`);
      fetchStatus();
    } catch (err) {
      console.error(err);
      setMessage("Could not issue a token.");
    }
  };

  const time = now.toLocaleTimeString("en-GB", { hour12: false });
  const date = now.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const shown = waiting.slice(0, 12);
  const extra = waiting.length - shown.length;

  return (
    <div className="qd-screen">
      {/* ================= HEADER ================= */}
      <header className="qd-header">
        <div className="qd-brand">
          <div className="qd-logo">SQ</div>
          <div className="qd-divider" />
          <div>
            <div className="qd-title">OPERATOR CONSOLE</div>
            <div className="qd-subtitle">
              Logged in as <b>{user.username}</b>
              <span className="op-counter-pick">
                Counter
                <select value={counter} onChange={(e) => changeCounter(e.target.value)}>
                  {Array.from({ length: 10 }, (_, i) => String(i + 1)).map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </span>
              <span className={online ? "qd-pill qd-live" : "qd-pill qd-offline"}>
                {online ? "Live" : "Offline"}
              </span>
            </div>
          </div>
        </div>

        <div className="op-header-right">
          <div className="qd-clock">
            <div className="qd-time">{time}</div>
            <div className="qd-date">{date}</div>
          </div>
          <button className="op-logout" onClick={onLogout}>Logout</button>
        </div>
      </header>

      {/* ================= MAIN ================= */}
      <main className="qd-main">
        {/* NOW SERVING + CONTROLS */}
        <section className="qd-panel">
          <div className="qd-panel-title">
            NOW SERVING
            <span className="qd-count">Counter {counter}</span>
          </div>

          <div className="qd-serving">
            <div className="qd-serving-token">{mine || "----"}</div>
            <div className="qd-counter">
              <div className="qd-counter-label">Counter</div>
              <div className="qd-counter-number">{counter}</div>
            </div>
          </div>

          <div className="op-actions">
            <button className="op-btn op-call" onClick={callNext} disabled={busy}>
              Call Next
            </button>
            <button className="op-btn op-skip" onClick={skip} disabled={busy || !mine}>
              Skip
            </button>
            <button className="op-btn op-recall" onClick={recall} disabled={busy}>
              Recall
            </button>
            <button className="op-btn op-complete" onClick={complete} disabled={busy || !mine}>
              Complete
            </button>
          </div>

          <div className="op-stats">
            <div className="op-stat">
              <div className="op-stat-value">{servedToday}</div>
              <div className="op-stat-label">Served by you today</div>
            </div>
            <div className="op-stat">
              <div className="op-stat-value">{waiting.length}</div>
              <div className="op-stat-label">Customers waiting</div>
            </div>
            <button className="op-issue" onClick={issueToken}>+ Issue Token</button>
          </div>
        </section>

        {/* WAITING QUEUE + OTHER COUNTERS */}
        <section className="qd-panel">
          <div className="qd-panel-title">
            WAITING QUEUE
            <span className="qd-count">{waiting.length} waiting</span>
          </div>

          {shown.length === 0 ? (
            <div className="qd-empty">No customers waiting</div>
          ) : (
            <div className="qd-grid">
              {shown.map((t, i) => (
                <div key={t} className={i === 0 ? "qd-chip qd-next" : "qd-chip"}>
                  {t}
                </div>
              ))}
            </div>
          )}
          {extra > 0 && <div className="qd-more">+ {extra} more in queue</div>}

          <div className="op-others">
            <div className="op-others-title">OTHER COUNTERS</div>
            {others.length === 0 ? (
              <div className="op-others-empty">No other counter is serving right now</div>
            ) : (
              <div className="op-others-list">
                {others.map((o) => (
                  <div key={o.token} className="op-other">
                    <span className="op-other-token">{o.token}</span>
                    <span>
                      Counter {o.counter || "-"} · {o.operator || "—"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* ================= STATUS BAR ================= */}
      <footer className="qd-ticker">
        <div className="qd-ticker-label">STATUS</div>
        <div className="qd-ticker-track op-status">{message}</div>
      </footer>
    </div>
  );
}

export default OperatorConsole;
