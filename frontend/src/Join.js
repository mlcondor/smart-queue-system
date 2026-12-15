import React, { useEffect, useRef, useState } from "react";
import API from "./api";
import "./Join.css";

/* ==========================================================
   VIRTUAL KIOSK — customer's phone
   Opened by scanning the QR code:  /join?c=<code>
   or the QR code on a printed kiosk ticket: /join?t=<id>&n=<token>
   1. Customer taps "Join the Queue" → gets a token
   2. Page shows their position and estimated wait, live
   3. When called, it shows which counter to go to (and vibrates)
   The ticket is kept on the phone, so reopening the page or
   scanning again shows the same ticket instead of a new one.
========================================================== */

const STORE_KEY = "sq_ticket";

function loadTicket() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY)) || null;
  } catch {
    return null;
  }
}

function saveTicket(t) {
  try {
    if (t) localStorage.setItem(STORE_KEY, JSON.stringify(t));
    else localStorage.removeItem(STORE_KEY);
  } catch {
    /* private browsing — ticket just won't survive a reload */
  }
}

function fmtWait(sec) {
  if (!sec || sec < 60) return "less than a minute";
  const m = Math.round(sec / 60);
  return m === 1 ? "about 1 minute" : `about ${m} minutes`;
}

// A printed kiosk ticket carries its own QR code: /join?t=<id>&n=<token>.
// Scanning it opens this page already tracking that ticket.
function ticketFromUrl() {
  const q = new URLSearchParams(window.location.search);
  const id = Number(q.get("t"));
  const token = q.get("n");
  if (!Number.isInteger(id) || id <= 0 || !token) return null;
  const t = { id, token };
  saveTicket(t);
  return t;
}

function Join() {
  const code = new URLSearchParams(window.location.search).get("c");

  const [ticket, setTicket] = useState(() => ticketFromUrl() || loadTicket()); // { id, token }
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(true);
  const lastStatus = useRef(null);

  /* ---------- Poll the ticket status every 3 seconds ---------- */
  useEffect(() => {
    if (!ticket) return;
    let stop = false;

    const poll = async () => {
      try {
        const res = await API.get(`/api/tickets/${ticket.id}`);
        if (stop) return;
        // A different token with this id means the queue was reset
        if (res.data.token !== ticket.token) {
          saveTicket(null);
          setTicket(null);
          return;
        }
        if (res.data.status === "serving" && lastStatus.current !== "serving") {
          if (navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 400]);
        }
        lastStatus.current = res.data.status;
        setStatus(res.data);
        setOnline(true);
      } catch (err) {
        if (stop) return;
        if (err.response?.status === 404) {
          saveTicket(null);
          setTicket(null);
        } else {
          setOnline(false);
        }
      }
    };

    poll();
    const timer = setInterval(poll, 3000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [ticket]);

  const join = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await API.post("/api/tokens", { source: "mobile", code });
      const t = { id: res.data.id, token: res.data.token };
      saveTicket(t);
      setTicket(t);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Could not reach the queue system. Check you are on the branch Wi-Fi and try again."
      );
    } finally {
      setBusy(false);
    }
  };

  const finish = () => {
    saveTicket(null);
    setTicket(null);
    setStatus(null);
    lastStatus.current = null;
  };

  /* ================= RENDER ================= */
  let body;

  if (ticket && !status) {
    body = <div className="jn-note">Loading your ticket…</div>;
  } else if (ticket && status) {
    const s = status.status;
    body = (
      <>
        <div className={`jn-ticket jn-${s}`}>
          <div className="jn-label">Your token</div>
          <div className="jn-token">{status.token}</div>

          {s === "waiting" && (
            <>
              <div className="jn-big">
                {status.ahead === 0 ? "You are next!" : `${status.ahead} ahead of you`}
              </div>
              <div className="jn-sub">Estimated wait: {fmtWait(status.estimatedWaitSec)}</div>
            </>
          )}

          {s === "serving" && (
            <>
              <div className="jn-big">It's your turn</div>
              <div className="jn-counter">
                Please go to <b>Counter {status.counter || "—"}</b>
              </div>
            </>
          )}

          {s === "completed" && <div className="jn-big">You have been served. Thank you!</div>}

          {s === "skipped" && (
            <>
              <div className="jn-big">Your token was called but you were not there</div>
              <div className="jn-sub">Please speak to a staff member at the counter.</div>
            </>
          )}
        </div>

        {s === "waiting" && (
          <div className="jn-note">
            Keep this page open. It updates by itself, and your phone will vibrate when
            it's your turn.
          </div>
        )}

        {(s === "completed" || s === "skipped") && (
          <button className="jn-btn jn-btn-light" onClick={finish}>
            Done
          </button>
        )}
      </>
    );
  } else if (!code) {
    body = (
      <div className="jn-card">
        <div className="jn-icon">📷</div>
        <div className="jn-big">Scan the QR code at the entrance</div>
        <div className="jn-sub">
          To join the queue from your phone, scan the QR code shown on the screen at the
          branch.
        </div>
      </div>
    );
  } else {
    body = (
      <div className="jn-card">
        <div className="jn-icon">🎫</div>
        <div className="jn-big">Join the queue</div>
        <div className="jn-sub">
          You'll get a token number on this phone and can see your place in the queue —
          no need to stand in line.
        </div>
        <button className="jn-btn" onClick={join} disabled={busy}>
          {busy ? "Joining…" : "Join the Queue"}
        </button>
        {error && <div className="jn-error">{error}</div>}
      </div>
    );
  }

  return (
    <div className="jn-page">
      <header className="jn-header">
        <div className="jn-logo">SQ</div>
        <div>
          <div className="jn-title">Smart Queue System</div>
          <div className="jn-subtitle">
            Main Branch
            {ticket && !online && <span className="jn-offline">Reconnecting…</span>}
          </div>
        </div>
      </header>

      <main className="jn-main">{body}</main>
    </div>
  );
}

export default Join;
