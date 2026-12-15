import React, { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import API from "./api";
import "./Join.css";

/* ==========================================================
   JOIN QR CODE (virtual kiosk)
   Shows a QR code that opens /join on the customer's phone.
   The code inside it changes every few minutes (see backend
   /api/join-code), so only people at the branch can join.
========================================================== */

const LOCAL = ["localhost", "127.0.0.1", "::1"];

// Where phones should open the join page.
export function joinBase(lanHosts) {
  if (process.env.REACT_APP_PUBLIC_URL) return process.env.REACT_APP_PUBLIC_URL;
  const { protocol, hostname, port } = window.location;
  // A phone can't open "localhost" — use this computer's Wi-Fi address instead
  const host = LOCAL.includes(hostname) && lanHosts?.length ? lanHosts[0] : hostname;
  return `${protocol}//${host}${port ? ":" + port : ""}`;
}

export function useJoinCode() {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let timer;
    let cancelled = false;

    const load = async () => {
      try {
        const res = await API.get("/api/join-code");
        if (cancelled) return;
        setInfo(res.data);
        setError(false);
        // Refresh just after the code changes (and at least every 60s)
        const wait = Math.min(res.data.expiresInSec + 1, 60);
        timer = setTimeout(load, wait * 1000);
      } catch {
        if (cancelled) return;
        setError(true);
        timer = setTimeout(load, 5000);
      }
    };

    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  const url = info ? `${joinBase(info.lanHosts)}/join?c=${info.code}` : null;
  return { url, error };
}

function JoinQR({ size = 220, showLink = false }) {
  const { url, error } = useJoinCode();

  if (error) return <div className="jq-msg">QR code unavailable — server offline</div>;
  if (!url) return <div className="jq-msg">Loading QR code…</div>;

  return (
    <div className="jq-wrap">
      <div className="jq-code">
        <QRCodeSVG value={url} size={size} level="M" marginSize={2} />
      </div>
      {showLink && <div className="jq-link">{url}</div>}
    </div>
  );
}

export default JoinQR;
