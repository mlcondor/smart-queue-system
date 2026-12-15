import React, { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import API from "./api";
import { joinBase } from "./JoinQR";
import "./Kiosk.css";

/* ==========================================================
   SELF-SERVICE TICKET KIOSK — /kiosk (public, no login)
   Runs full screen on the ticket dispenser at the door.
   1. Customer taps "Get your token"
   2. The next token is issued (source = kiosk)
   3. A ticket is printed: token, time, people ahead and a QR
      code to follow the queue on a phone
   4. The screen shows the number, then resets for the next
      customer

   Printing: the ticket below is only visible when printing
   (see Kiosk.css, @page 80 mm). Start Chrome on the kiosk with
     chrome --kiosk --kiosk-printing http://<server>:3000/kiosk
   and it prints straight to the default (receipt) printer
   without showing a dialog. Add ?print=off to the address to
   test without a printer.
========================================================== */

const BRANCH = "Main Branch";
const RESET_AFTER_MS = 8000;

function Kiosk() {
  const printing = new URLSearchParams(window.location.search).get("print") !== "off";

  const [waiting, setWaiting] = useState(null);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState(null); // { id, token, ahead, estimatedWaitSec, issuedAt }
  const [error, setError] = useState("");
  const [lanHosts, setLanHosts] = useState([]);
  const resetTimer = useRef(null);

  /* ---------- Queue length on the welcome screen ---------- */
  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const res = await API.get("/api/status");
        if (stop) return;
        setWaiting((res.data.waiting || []).length);
        setOnline(true);
      } catch {
        if (!stop) setOnline(false);
      }
    };
    load();
    const t = setInterval(load, 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  /* ---------- Server's network address, for the ticket QR code ---------- */
  useEffect(() => {
    API.get("/api/join-code")
      .then((res) => setLanHosts(res.data.lanHosts || []))
      .catch(() => {});
  }, []);

  useEffect(() => () => clearTimeout(resetTimer.current), []);

  /* ---------- Print once the ticket is on the page ---------- */
  useEffect(() => {
    if (!ticket || !printing) return;
    // let React draw the ticket and its QR code before printing
    const t = setTimeout(() => window.print(), 300);
    return () => clearTimeout(t);
  }, [ticket, printing]);

  const getToken = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await API.post("/api/tokens", { source: "kiosk" });
      let info = { ahead: null, estimatedWaitSec: 0, issuedAt: new Date().toISOString() };
      try {
        const s = await API.get(`/api/tickets/${res.data.id}`);
        info = { ahead: s.data.ahead, estimatedWaitSec: s.data.estimatedWaitSec, issuedAt: s.data.issuedAt };
      } catch {
        /* the ticket can still be printed without these */
      }
      setTicket({ id: res.data.id, token: res.data.token, ...info });
      clearTimeout(resetTimer.current);
      resetTimer.current = setTimeout(() => setTicket(null), RESET_AFTER_MS);
    } catch {
      setError("Sorry, we could not issue a token. Please ask a member of staff.");
    } finally {
      setBusy(false);
    }
  };

  const trackUrl = ticket
    ? `${joinBase(lanHosts)}/join?t=${ticket.id}&n=${encodeURIComponent(ticket.token)}`
    : "";

  const when = ticket ? new Date(ticket.issuedAt || Date.now()) : null;
  const waitMin = ticket ? Math.max(1, Math.round((ticket.estimatedWaitSec || 0) / 60)) : 0;

  return (
    <div className="ks-page">
      {/* ================= SCREEN ================= */}
      <div className="ks-screen">
        <header className="ks-header">
          <div className="ks-logo">SQ</div>
          <div>
            <div className="ks-title">Smart Queue System</div>
            <div className="ks-subtitle">{BRANCH}</div>
          </div>
          <div className={online ? "ks-pill" : "ks-pill ks-off"}>{online ? "Live" : "Offline"}</div>
        </header>

        <main className="ks-main">
          {!ticket ? (
            <>
              <div className="ks-welcome">Welcome</div>
              <div className="ks-hint">Tap the button to get your queue token</div>
              <button className="ks-btn" onClick={getToken} disabled={busy || !online}>
                {busy ? "Please wait…" : "🎫  Get your token"}
              </button>
              <div className="ks-waiting">
                {waiting === null ? "" : waiting === 1 ? "1 person waiting" : `${waiting} people waiting`}
              </div>
              {error && <div className="ks-error">{error}</div>}
              {!online && <div className="ks-error">The kiosk cannot reach the server. Please ask a member of staff.</div>}
            </>
          ) : (
            <div className="ks-done">
              <div className="ks-label">Your token</div>
              <div className="ks-token">{ticket.token}</div>
              <div className="ks-hint">
                {printing ? "Please take your ticket below." : "Please note your number."}
              </div>
              <div className="ks-hint">Watch the screen and listen for your number.</div>
              <button className="ks-btn ks-btn-light" onClick={() => setTicket(null)}>
                Done
              </button>
            </div>
          )}
        </main>
      </div>

      {/* ================= PRINTED TICKET (80 mm) ================= */}
      {ticket && (
        <div className="ks-print">
          <div className="kp-branch">Smart Queue System</div>
          <div className="kp-sub">{BRANCH}</div>
          <div className="kp-rule" />
          <div className="kp-label">YOUR TOKEN</div>
          <div className="kp-token">{ticket.token}</div>
          {ticket.ahead !== null && (
            <div className="kp-line">
              {ticket.ahead === 0 ? "You are next" : `${ticket.ahead} ahead of you`}
              {" · about "}
              {waitMin} min
            </div>
          )}
          <div className="kp-line">
            {when.toLocaleDateString("en-GB")} {when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
          </div>
          <div className="kp-rule" />
          <div className="kp-qr" data-url={trackUrl}>
            <QRCodeSVG value={trackUrl} size={120} level="M" marginSize={1} />
          </div>
          <div className="kp-small">Scan on the branch Wi-Fi to follow your place in the queue</div>
          <div className="kp-small">Please keep this ticket until you are served</div>
        </div>
      )}
    </div>
  );
}

export default Kiosk;
