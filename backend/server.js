const express = require("express");
const cors = require("cors");
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");

const app = express();
const PORT = 5000;

/* ===========================
   ✅ MIDDLEWARE
=========================== */
app.use(cors());
app.use(express.json());

/* ===========================
   ✅ DATABASE CONNECTION
=========================== */
const pool = mysql.createPool({
  host: "localhost",
  user: "root",
  password: "Sulayman@6058",
  database: "smart_queue_db",
  waitForConnections: true,
});

/* ===========================
   ✅ LOGIN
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
        username: user.username,
        role: user.role,
      },
    });

  } catch (err) {
    console.error("LOGIN ERROR:", err);
    res.status(500).json(err);
  }
});

/* ===========================
   ✅ CREATE TOKEN
=========================== */
app.post("/api/tokens", async (req, res) => {
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      "SELECT prefix, current_token_number FROM service_queues WHERE id = 1 FOR UPDATE"
    );

    let next = rows[0].current_token_number + 1;
    let tokenNumber = `${rows[0].prefix}-${String(next).padStart(3, "0")}`;

    await conn.query(
      "UPDATE service_queues SET current_token_number = ? WHERE id = 1",
      [next]
    );

    await conn.query(
      "INSERT INTO tokens (token_number, queue_id, status) VALUES (?, 1, 'waiting')",
      [tokenNumber]
    );

    await conn.commit();

    res.json({ token: tokenNumber });

  } catch (err) {
    await conn.rollback();
    console.error("TOKEN ERROR:", err);
    res.status(500).json(err);
  } finally {
    conn.release();
  }
});

/* ===========================
   ✅ CALL NEXT TOKEN (FIXED LOGIC)
=========================== */
const callNext = async (req, res) => {
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    // ✅ Complete current serving token
    await conn.query(
      "UPDATE tokens SET status='completed', completed_at = NOW() WHERE status='serving'"
    );

    // ✅ Get next waiting token
    const [rows] = await conn.query(
      "SELECT * FROM tokens WHERE status='waiting' ORDER BY id ASC LIMIT 1 FOR UPDATE"
    );

    if (!rows.length) {
      await conn.commit();
      return res.json({ message: "No tokens waiting" });
    }

    const token = rows[0];

    // ✅ Set token to serving
    await conn.query(
      "UPDATE tokens SET status='serving', called_at = NOW() WHERE id = ?",
      [token.id]
    );

    await conn.commit();

    res.json({
      success: true,
      current: token.token_number,
    });

  } catch (err) {
    await conn.rollback();
    console.error("CALL NEXT ERROR:", err);
    res.status(500).json(err);
  } finally {
    conn.release();
  }
};

app.post("/api/tokens/next", callNext);
app.get("/api/tokens/next", callNext);

/* ===========================
   ✅ SERVE TOKEN (OPTIONAL)
=========================== */
app.post("/api/tokens/:id/serve", async (req, res) => {
  try {
    await pool.query(
      "UPDATE tokens SET status = 'serving', served_at = NOW() WHERE id = ?",
      [req.params.id]
    );

    res.json({ success: true });

  } catch (err) {
    console.error(err);
    res.status(500).json(err);
  }
});

/* ===========================
   ✅ COMPLETE TOKEN (MANUAL)
=========================== */
app.post("/api/tokens/:id/complete", async (req, res) => {
  try {
    await pool.query(
      "UPDATE tokens SET status = 'completed', completed_at = NOW() WHERE id = ?",
      [req.params.id]
    );

    res.json({ success: true });

  } catch (err) {
    console.error(err);
    res.status(500).json(err);
  }
});

/* ===========================
   ✅ SKIP TOKEN
=========================== */
app.post("/api/tokens/:id/skip", async (req, res) => {
  try {
    await pool.query(
      "UPDATE tokens SET status = 'skipped' WHERE id = ?",
      [req.params.id]
    );

    res.json({ success: true });

  } catch (err) {
    console.error(err);
    res.status(500).json(err);
  }
});

/* ===========================
   ✅ STATUS (FULL VIEW)
=========================== */
app.get("/api/status", async (req, res) => {
  try {
    // ✅ Waiting
    const [waiting] = await pool.query(
      "SELECT token_number FROM tokens WHERE status='waiting' ORDER BY id ASC"
    );

    // ✅ Current
    const [current] = await pool.query(
      "SELECT token_number FROM tokens WHERE status='serving' LIMIT 1"
    );

    // ✅ Last called (completed)
    const [called] = await pool.query(
      "SELECT token_number FROM tokens WHERE status='completed' ORDER BY id DESC LIMIT 5"
    );

    res.json({
      current: current[0]?.token_number || null,
      waiting: waiting.map(t => t.token_number),
      called: called.map(t => t.token_number),
    });

  } catch (err) {
    console.error("STATUS ERROR:", err);
    res.status(500).json(err);
  }
});

/* ===========================
   ✅ GET ALL TOKENS
=========================== */
app.get("/api/tokens", async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT * FROM tokens ORDER BY id DESC"
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json(err);
  }
});

/* ===========================
   ✅ ROOT
=========================== */
app.get("/", (req, res) => {
  res.send("✅ Smart Queue Backend Running");
});

/* ===========================
   ✅ START SERVER
=========================== */
app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});