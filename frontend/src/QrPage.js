import React from "react";
import JoinQR from "./JoinQR";
import "./Join.css";

/* ==========================================================
   /qr — full-screen "Scan to join" page
   For a tablet or screen at the entrance. The QR code
   refreshes on its own, so leave this page open.
========================================================== */
function QrPage() {
  return (
    <div className="qp-page">
      <div className="qp-title">Skip the line — join from your phone</div>
      <JoinQR size={Math.min(window.innerWidth, window.innerHeight) * 0.45} showLink />
      <div className="qp-steps">
        <div className="qp-step">1. Scan with your phone camera</div>
        <div className="qp-step">2. Tap "Join the Queue"</div>
        <div className="qp-step">3. Wait — we'll show you when it's your turn</div>
      </div>
      <div className="qp-sub">
        No smartphone? Ask at the reception desk for a printed token.
      </div>
    </div>
  );
}

export default QrPage;
