require("dotenv").config();
const express = require("express");
const cors = require("cors");
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const os = require("os");

const app = express();
const PORT = Number(process.env.PORT) || 5000;

/* ===========================
  MIDDLEWARE
=========================== */
app.use(cors());
app.use(express.json());

/* ===========================
   DATABASE CONNECTION
=========================== */
/* Settings come from backend/.env (copy .env.example to .env).
   Never write passwords in this file. */
const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "smart_queue_db",
  waitForConnections: true,
});

/* ===========================
   AUTO-MIGRATION
   Adds the columns needed to know WHICH operator served
   each token and at WHICH counter (and issued_at if missing). Runs once at startup and
   only adds a column if it is missing — safe to run every time.
=========================== */
async function migrate() {
  const [cols] = await pool.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tokens'`
  );
  const have = new Set(cols.map((c) => c.COLUMN_NAME));

  if (!have.has("served_by")) {
    await pool.query("ALTER TABLE tokens ADD COLUMN served_by VARCHAR(100) NULL");
    console.log("✔ Added tokens.served_by");
  }
  if (!have.has("counter_no")) {
    await pool.query("ALTER TABLE tokens ADD COLUMN counter_no INT NULL");
    console.log("✔ Added tokens.counter_no");
  }
  if (!have.has("issued_at")) {
    await pool.query(
      "ALTER TABLE tokens ADD COLUMN issued_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP"
    );
    console.log("✔ Added tokens.issued_at");
  }
  if (!have.has("source")) {
    await pool.query(
      "ALTER TABLE tokens ADD COLUMN source VARCHAR(10) NOT NULL DEFAULT 'kiosk'"
    );
    console.log("✔ Added tokens.source");
  }
}

/* ===========================
   VIRTUAL KIOSK (QR CODE JOIN)
   The display screen shows a QR code that changes every
   JOIN_WINDOW_SEC seconds. A phone can only join the queue
   with a code that is current, so customers must be at the
   branch — a photo of an old QR code stops working.
=========================== */
const JOIN_SECRET = process.env.JOIN_SECRET || crypto.randomBytes(32).toString("hex");
const JOIN_WINDOW_SEC = 300; // QR code changes every 5 minutes

function joinCodeFor(windowIndex) {
  return crypto
    .createHmac("sha256", JOIN_SECRET)
    .update(String(windowIndex))
    .digest("hex")
    .slice(0, 10);
}

function currentWindow() {
  return Math.floor(Date.now() / 1000 / JOIN_WINDOW_SEC);
}

// Accept the current code and the previous one (grace period for
// a customer who scanned just before the code changed).
function isValidJoinCode(code) {
  if (typeof code !== "string") return false;
  const w = currentWindow();
  return code === joinCodeFor(w) || code === joinCodeFor(w - 1);
}

// The computer's local network addresses, so the QR code can point
// phones to this machine instead of "localhost".
function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === "IPv4" && !a.internal) out.push(a.address);
    }
  }
  return out;
}

/* Helper: read operator + counter sent by the operator console */
function who(req) {
  const operator = req.body?.operator || null;
  const counter = req.body?.counter ? Number(req.body.counter) : null;
  return { operator, counter };
}

/* ===========================
   LOGIN
=========================== */
app.post("/api/login", async (req, res) => {
  try {
    const { username, password } = req.body;

    const [users] = await pool.query(
      "SELECT * FROM users WHERE username = ?",
      [username]
    );

    if (!users.length) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const user = users[0];
    const valid = await bcrypt.compare(password, user.password_hash);

    if (!valid) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
      },
    });
  } catch (err) {
    console.error("LOGIN ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* ===========================
   ADMIN: GET USERS
=========================== */
app.get("/api/users", async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT id, username, role FROM users ORDER BY id DESC"
    );
    res.json(rows);
  } catch (err) {
    console.error("GET USERS ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* ===========================
   ADMIN: ADD USER
=========================== */
app.post("/api/users", async (req, res) => {
  try {
    const { username, password, role } = req.body;

    if (!username || !password) {
      return res.json({ success: false, message: "Missing fields" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    await pool.query(
      "INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)",
      [username, hashedPassword, role]
    );

    res.json({ success: true });
  } catch (err) {
    console.error("ADD USER ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* ===========================
   ADMIN: DELETE USER
=========================== */
app.delete("/api/users/:id", async (req, res) => {
  try {
    await pool.query("DELETE FROM users WHERE id = ?", [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    console.error("DELETE USER ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* ===========================
  ADMIN: GET QUEUE CONFIG
=========================== */
app.get("/api/queue", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT * FROM service_queues WHERE id = 1");
    res.json(rows[0]);
  } catch (err) {
    console.error("QUEUE GET ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* ===========================
   ADMIN: UPDATE QUEUE CONFIG
=========================== */
app.post("/api/queue", async (req, res) => {
  try {
    const { prefix, current_token_number } = req.body;

    await pool.query(
      "UPDATE service_queues SET prefix=?, current_token_number=? WHERE id=1",
      [prefix, current_token_number]
    );

    res.json({ success: true });
  } catch (err) {
    console.error("QUEUE UPDATE ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* ===========================
   QR JOIN CODE (for the display screen / QR page)
=========================== */
app.get("/api/join-code", (req, res) => {
  const w = currentWindow();
  const nextChange = (w + 1) * JOIN_WINDOW_SEC - Math.floor(Date.now() / 1000);
  res.json({
    code: joinCodeFor(w),
    expiresInSec: nextChange,
    windowSec: JOIN_WINDOW_SEC,
    lanHosts: lanAddresses(),
  });
});

/* ===========================
   CREATE TOKEN
   body.source = "kiosk"   (default) → self-service kiosk at the door
                             (customer taps the screen, ticket is printed)
   body.source = "counter" → issued by staff (Operator Console / Admin Panel),
                             e.g. when the kiosk is out of paper
   body.source = "mobile"  → customer scanned the QR code;
                             body.code must be a current join code
=========================== */
app.post("/api/tokens", async (req, res) => {
  const source = ["mobile", "counter"].includes(req.body?.source) ? req.body.source : "kiosk";

  if (source === "mobile" && !isValidJoinCode(req.body?.code)) {
    return res.status(403).json({
      message: "This QR code has expired. Please scan the code on the screen again.",
    });
  }

  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      "SELECT prefix, current_token_number FROM service_queues WHERE id = 1 FOR UPDATE"
    );

    const next = rows[0].current_token_number + 1;
    const tokenNumber = `${rows[0].prefix}-${String(next).padStart(3, "0")}`;

    await conn.query(
      "UPDATE service_queues SET current_token_number = ? WHERE id = 1",
      [next]
    );

    const [result] = await conn.query(
      "INSERT INTO tokens (token_number, queue_id, status, issued_at, source) VALUES (?, 1, 'waiting', NOW(), ?)",
      [tokenNumber, source]
    );

    await conn.commit();
    res.json({ token: tokenNumber, id: result.insertId, source });
  } catch (err) {
    await conn.rollback();
    console.error("TOKEN ERROR:", err);
    res.status(500).json({ message: "Server error" });
  } finally {
    conn.release();
  }
});

/* ===========================
   TICKET STATUS (customer's phone)
   Position in the queue, estimated wait and, once called,
   which counter to go to.
=========================== */
const DEFAULT_SERVICE_SEC = 180; // used until there is data for today
const MIN_SERVICE_SEC = 30;

app.get("/api/tickets/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: "Invalid ticket" });
    }

    const [rows] = await pool.query(
      "SELECT id, token_number, status, counter_no, issued_at, called_at FROM tokens WHERE id = ?",
      [id]
    );
    if (!rows.length) return res.status(404).json({ message: "Ticket not found" });
    const t = rows[0];

    let ahead = 0;
    let estimatedWaitSec = 0;

    if (t.status === "waiting") {
      const [[a]] = await pool.query(
        "SELECT COUNT(*) AS c FROM tokens WHERE status='waiting' AND id < ?",
        [id]
      );
      ahead = Number(a.c);

      const [[avg]] = await pool.query(
        `SELECT AVG(TIMESTAMPDIFF(SECOND, called_at, completed_at)) AS s
         FROM tokens WHERE status='completed' AND DATE(completed_at)=CURDATE()`
      );
      const [[ops]] = await pool.query(
        "SELECT COUNT(DISTINCT served_by) AS c FROM tokens WHERE status='serving'"
      );
      // Use today's real average once there is one, but never less than
      // MIN_SERVICE_SEC so a few very quick services don't show "0 min"
      const avgSec = Number(avg.s) || 0;
      const perCustomer = avgSec > 0 ? Math.max(avgSec, MIN_SERVICE_SEC) : DEFAULT_SERVICE_SEC;
      const counters = Math.max(1, Number(ops.c));
      estimatedWaitSec = Math.round(((ahead + 1) * perCustomer) / counters);
    }

    res.json({
      id: t.id,
      token: t.token_number,
      status: t.status,
      counter: t.counter_no,
      ahead,
      position: t.status === "waiting" ? ahead + 1 : null,
      estimatedWaitSec,
      issuedAt: t.issued_at,
      calledAt: t.called_at,
    });
  } catch (err) {
    console.error("TICKET STATUS ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* ---------------------------------------------------------
   Each operator has their OWN "serving" token.
   (served_by = operator's username). Tokens with no
   served_by are old records from before this change.
--------------------------------------------------------- */
const MY_SERVING = "status='serving' AND (served_by = ? OR served_by IS NULL)";

async function callNextFor(conn, operator, counter) {
  const [rows] = await conn.query(
    "SELECT * FROM tokens WHERE status='waiting' ORDER BY id ASC LIMIT 1 FOR UPDATE"
  );
  if (!rows.length) return null;

  const token = rows[0];
  await conn.query(
    "UPDATE tokens SET status='serving', called_at=NOW(), served_by=?, counter_no=? WHERE id=?",
    [operator, counter, token.id]
  );
  return token.token_number;
}

/* ===========================
   CALL NEXT TOKEN
=========================== */
app.post("/api/tokens/next", async (req, res) => {
  const { operator, counter } = who(req);
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    // Finish whatever this operator was serving
    await conn.query(
      `UPDATE tokens SET status='completed', completed_at=NOW(),
       served_by = COALESCE(served_by, ?) WHERE ${MY_SERVING}`,
      [operator, operator]
    );

    const next = await callNextFor(conn, operator, counter);
    await conn.commit();

    if (!next) return res.json({ message: "No tokens waiting" });
    res.json({ success: true, current: next });
  } catch (err) {
    await conn.rollback();
    console.error("CALL NEXT ERROR:", err);
    res.status(500).json({ message: "Server error" });
  } finally {
    conn.release();
  }
});

/* ===========================
   SKIP CURRENT TOKEN
=========================== */
app.post("/api/tokens/skip", async (req, res) => {
  const { operator, counter } = who(req);
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [currentRows] = await conn.query(
      `SELECT * FROM tokens WHERE ${MY_SERVING} LIMIT 1 FOR UPDATE`,
      [operator]
    );

    if (!currentRows.length) {
      await conn.commit();
      return res.json({ message: "No active token to skip" });
    }

    await conn.query(
      "UPDATE tokens SET status='skipped', served_by=COALESCE(served_by, ?) WHERE id=?",
      [operator, currentRows[0].id]
    );

    const next = await callNextFor(conn, operator, counter);
    await conn.commit();

    res.json({ current: next });
  } catch (err) {
    await conn.rollback();
    console.error("SKIP ERROR:", err);
    res.status(500).json({ message: "Server error" });
  } finally {
    conn.release();
  }
});

/* ===========================
   RECALL LAST SKIPPED TOKEN
   The customer currently at the counter goes back
   into the waiting queue (keeps their place).
=========================== */
app.post("/api/tokens/recall", async (req, res) => {
  const { operator, counter } = who(req);
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      "SELECT * FROM tokens WHERE status='skipped' ORDER BY id DESC LIMIT 1 FOR UPDATE"
    );

    if (!rows.length) {
      await conn.commit();
      return res.json({ message: "No skipped tokens to recall" });
    }

    await conn.query(
      `UPDATE tokens SET status='waiting', called_at=NULL, served_by=NULL, counter_no=NULL
       WHERE ${MY_SERVING}`,
      [operator]
    );

    const token = rows[0];
    await conn.query(
      "UPDATE tokens SET status='serving', called_at=NOW(), served_by=?, counter_no=? WHERE id=?",
      [operator, counter, token.id]
    );

    await conn.commit();
    res.json({ token: token.token_number });
  } catch (err) {
    await conn.rollback();
    console.error("RECALL ERROR:", err);
    res.status(500).json({ message: "Server error" });
  } finally {
    conn.release();
  }
});

/* ===========================
   COMPLETE CURRENT TOKEN
=========================== */
app.post("/api/tokens/complete", async (req, res) => {
  const { operator, counter } = who(req);
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    await conn.query(
      `UPDATE tokens SET status='completed', completed_at=NOW(),
       served_by = COALESCE(served_by, ?) WHERE ${MY_SERVING}`,
      [operator, operator]
    );

    const next = await callNextFor(conn, operator, counter);
    await conn.commit();

    res.json({ next });
  } catch (err) {
    await conn.rollback();
    console.error("COMPLETE ERROR:", err);
    res.status(500).json({ message: "Server error" });
  } finally {
    conn.release();
  }
});

/* ===========================
   STATUS
   ?operator=name  → also returns that operator's own token ("mine")
=========================== */
app.get("/api/status", async (req, res) => {
  try {
    const [waiting] = await pool.query(
      "SELECT token_number FROM tokens WHERE status='waiting' ORDER BY id ASC"
    );

    const [serving] = await pool.query(
      `SELECT token_number, served_by, counter_no FROM tokens
       WHERE status='serving' ORDER BY called_at DESC`
    );

    const [called] = await pool.query(
      "SELECT token_number FROM tokens WHERE status='completed' ORDER BY id DESC LIMIT 5"
    );

    const [skipped] = await pool.query(
      "SELECT token_number FROM tokens WHERE status='skipped' ORDER BY id DESC LIMIT 5"
    );

    const op = req.query.operator;
    let mine = null;
    let myServedToday = 0;

    if (op) {
      const m = serving.find((s) => s.served_by === op);
      mine = m ? m.token_number : null;

      const [[cnt]] = await pool.query(
        `SELECT COUNT(*) AS c FROM tokens
         WHERE status='completed' AND served_by=? AND DATE(completed_at)=CURDATE()`,
        [op]
      );
      myServedToday = cnt.c;
    }

    res.json({
      current: serving[0]?.token_number || null, // latest called (for TV display)
      currentCounter: serving[0]?.counter_no || null,
      serving: serving.map((s) => ({
        token: s.token_number,
        operator: s.served_by,
        counter: s.counter_no,
      })),
      mine,
      myServedToday,
      waiting: waiting.map((t) => t.token_number),
      called: called.map((t) => t.token_number),
      skipped: skipped.map((t) => t.token_number),
    });
  } catch (err) {
    console.error("STATUS ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* ===========================
   ADMIN DASHBOARD STATS
   ?range=today | week | all
=========================== */
app.get("/api/dashboard", async (req, res) => {
  try {
    const range = ["today", "week", "all"].includes(req.query.range)
      ? req.query.range
      : "today";

    // Which date a token "belongs" to: when it finished, or when it was called
    const when = "COALESCE(completed_at, called_at)";
    const inRange = (col) =>
      range === "today"
        ? `DATE(${col}) = CURDATE()`
        : range === "week"
        ? `${col} >= CURDATE() - INTERVAL 6 DAY`
        : "1=1";

    // ---- Headline numbers ----
    const [[totals]] = await pool.query(
      `SELECT
         SUM(status='completed') AS served,
         SUM(status='skipped')   AS skipped,
         AVG(CASE WHEN status='completed'
             THEN TIMESTAMPDIFF(SECOND, called_at, completed_at) END) AS avgServiceSec,
         AVG(TIMESTAMPDIFF(SECOND, issued_at, called_at)) AS avgWaitSec
       FROM tokens
       WHERE called_at IS NOT NULL AND ${inRange(when)}`
    );

    const [[issued]] = await pool.query(
      `SELECT COUNT(*) AS c,
         SUM(source='kiosk')   AS kiosk,
         SUM(source='counter') AS counter,
         SUM(source='mobile')  AS mobile
       FROM tokens WHERE ${inRange("issued_at")}`
    );

    const [[live]] = await pool.query(
      `SELECT SUM(status='waiting') AS waiting, SUM(status='serving') AS serving FROM tokens`
    );

    // ---- Per operator ----
    const [operators] = await pool.query(
      "SELECT username FROM users WHERE role='operator' ORDER BY username"
    );

    const [perOp] = await pool.query(
      `SELECT served_by,
         SUM(status='completed') AS served,
         SUM(status='skipped')   AS skipped,
         AVG(CASE WHEN status='completed'
             THEN TIMESTAMPDIFF(SECOND, called_at, completed_at) END) AS avgServiceSec,
         MAX(completed_at) AS lastServed
       FROM tokens
       WHERE called_at IS NOT NULL AND status IN ('completed','skipped') AND ${inRange(when)}
       GROUP BY served_by`
    );

    const [servingNow] = await pool.query(
      "SELECT token_number, served_by, counter_no FROM tokens WHERE status='serving'"
    );

    const byName = {};
    perOp.forEach((r) => (byName[r.served_by || "__none"] = r));

    const operatorStats = operators.map(({ username }) => {
      const r = byName[username] || {};
      const now = servingNow.find((s) => s.served_by === username);
      return {
        operator: username,
        served: Number(r.served || 0),
        skipped: Number(r.skipped || 0),
        avgServiceSec: r.avgServiceSec ? Math.round(r.avgServiceSec) : null,
        lastServed: r.lastServed || null,
        servingNow: now ? now.token_number : null,
        counter: now ? now.counter_no : null,
      };
    });

    // Tokens served before operators were tracked
    if (byName.__none && Number(byName.__none.served) > 0) {
      operatorStats.push({
        operator: "Unassigned (older records)",
        served: Number(byName.__none.served),
        skipped: Number(byName.__none.skipped || 0),
        avgServiceSec: byName.__none.avgServiceSec
          ? Math.round(byName.__none.avgServiceSec)
          : null,
        lastServed: byName.__none.lastServed,
        servingNow: null,
        counter: null,
      });
    }

    operatorStats.sort((a, b) => b.served - a.served);

    // ---- Trend: by hour for today, by day otherwise ----
    const bucket = range === "today" ? "HOUR(completed_at)" : "DATE(completed_at)";
    const [trend] = await pool.query(
      `SELECT ${bucket} AS bucket, COUNT(*) AS served
       FROM tokens
       WHERE status='completed' AND ${inRange("completed_at")}
       GROUP BY bucket ORDER BY bucket`
    );

    // ---- Recent completed ----
    const [recent] = await pool.query(
      `SELECT token_number, served_by, counter_no, completed_at,
         TIMESTAMPDIFF(SECOND, called_at, completed_at) AS durationSec
       FROM tokens
       WHERE status='completed' AND ${inRange("completed_at")}
       ORDER BY completed_at DESC LIMIT 10`
    );

    res.json({
      range,
      totals: {
        issued: Number(issued.c || 0),
        issuedKiosk: Number(issued.kiosk || 0),
        issuedCounter: Number(issued.counter || 0),
        issuedMobile: Number(issued.mobile || 0),
        served: Number(totals.served || 0),
        skipped: Number(totals.skipped || 0),
        waiting: Number(live.waiting || 0),
        serving: Number(live.serving || 0),
        avgServiceSec: totals.avgServiceSec ? Math.round(totals.avgServiceSec) : null,
        avgWaitSec: totals.avgWaitSec ? Math.round(totals.avgWaitSec) : null,
      },
      operators: operatorStats,
      trend: trend.map((t) => ({ bucket: t.bucket, served: Number(t.served) })),
      recent,
    });
  } catch (err) {
    console.error("DASHBOARD ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* ===========================
   ROOT
=========================== */
app.get("/", (req, res) => {
  res.send("Smart Queue Backend Running");
});

/* ===========================
   START SERVER
=========================== */
migrate()
  .catch((err) => console.error("MIGRATION ERROR:", err.message))
  .finally(() => {
    app.listen(PORT, () => {
      console.log(`🚀 Server running on http://localhost:${PORT}`);
    });
  });
