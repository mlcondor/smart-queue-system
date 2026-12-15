import React, { useEffect, useRef, useState } from "react";
import API from "./api";
import "./Display.css";
import JoinQR from "./JoinQR";

/* ==========================================================
   PUBLIC QUEUE DISPLAY (TV screen)
   Open:  http://localhost:3000/display
   Shows the most recently called token and the counter
   the operator chose in the Operator Console.
========================================================== */

const MAX_WAITING_SHOWN = 12;

const TICKER_MESSAGE =
  "Welcome to Smart Queue System  •  Please keep your token slip until you are served  •  " +
  "Listen for your token number and proceed to the counter shown  •  " +
  "Thank you for your patience";

function Display() {
  const [current, setCurrent] = useState(null);
  const [counter, setCounter] = useState(null);
  const [waiting, setWaiting] = useState([]);
  const [online, setOnline] = useState(true);
  const [now, setNow] = useState(new Date());
  const [flash, setFlash] = useState(false);

  const lastToken = useRef(null);

  /* ---------- Fetch queue status every 2 seconds ---------- */
  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await API.get("/api/status");
        const next = res.data.current || null;

        // Flash the "Now Serving" panel when a new token is called
        if (next && next !== lastToken.current) {
          setFlash(true);
          setTimeout(() => setFlash(false), 3000);
        }
        lastToken.current = next;

        setCurrent(next);
        setCounter(res.data.currentCounter || null);
        setWaiting(res.data.waiting || []);
        setOnline(true);
      } catch (err) {
        console.error(err);
        setOnline(false);
      }
    };

    fetchStatus();
    const interval = setInterval(fetchStatus, 2000);
    return () => clearInterval(interval);
  }, []);

  /* ---------- Live clock ---------- */
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const time = now.toLocaleTimeString("en-GB", { hour12: false });
  const date = now.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const shown = waiting.slice(0, MAX_WAITING_SHOWN);
  const extra = waiting.length - shown.length;

  return (
    <div className="qd-screen">
      {/* ================= HEADER ================= */}
      <header className="qd-header">
        <div className="qd-brand">
          <div className="qd-logo">SQ</div>
          <div className="qd-divider" />
          <div>
            <div className="qd-title">QUEUE DISPLAY</div>
            <div className="qd-subtitle">
              Smart Queue System — Main Branch
              <span className={online ? "qd-pill qd-live" : "qd-pill qd-offline"}>
                {online ? "Live" : "Offline"}
              </span>
            </div>
          </div>
        </div>

        <div className="qd-clock">
          <div className="qd-time">{time}</div>
          <div className="qd-date">{date}</div>
        </div>
      </header>

      {/* ================= MAIN PANELS ================= */}
      <main className="qd-main qd-main-qr">
        {/* NOW SERVING */}
        <section className={flash ? "qd-panel qd-flash" : "qd-panel"}>
          <div className="qd-panel-title">NOW SERVING</div>

          <div className="qd-serving">
            <div className="qd-serving-token">{current || "----"}</div>

            <div className="qd-counter">
              <div className="qd-counter-label">Proceed to Counter</div>
              <div className="qd-counter-number">{current && counter ? counter : "-"}</div>
            </div>
          </div>

          {!current && (
            <div className="qd-empty">No customer is being served right now</div>
          )}
        </section>

        {/* WAITING QUEUE */}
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
        </section>

        {/* JOIN FROM YOUR PHONE (virtual kiosk) */}
        <section className="qd-panel qd-qr-panel">
          <div className="qd-panel-title">JOIN BY PHONE</div>
          <div className="qd-qr-body">
            <JoinQR size={Math.round(window.innerHeight * 0.3)} />
            <div className="qd-qr-text">
              Scan with your phone camera to get a token and track your place in the queue
            </div>
          </div>
        </section>
      </main>

      {/* ================= TICKER ================= */}
      <footer className="qd-ticker">
        <div className="qd-ticker-label">NOTICE</div>
        <div className="qd-ticker-track">
          <div className="qd-ticker-text">
            <span>{TICKER_MESSAGE}</span>
            <span>{TICKER_MESSAGE}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default Display;
