import React, { useState, useEffect } from "react";
import API from "./api";
import "./App.css";
import Display from "./Display";
import OperatorConsole from "./OperatorConsole";
import Dashboard from "./Dashboard";
import Join from "./Join";
import QrPage from "./QrPage";
import Kiosk from "./Kiosk";

function App() {
  // Read the saved login straight away so pages don't flash "Access Denied"
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("user")) || null;
    } catch {
      return null;
    }
  });
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const [current, setCurrent] = useState(null);
  const [waiting, setWaiting] = useState([]);
  const [called, setCalled] = useState([]);
  const [skipped, setSkipped] = useState([]);

  const [users, setUsers] = useState([]);
  const [newUser, setNewUser] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [prefix, setPrefix] = useState("");
  const [tokenNumber, setTokenNumber] = useState(1);

  const [error, setError] = useState("");

  /* ===========================
     FETCH STATUS
  =========================== */
  const fetchStatus = async () => {
    try {
      const res = await API.get("/api/status");
      setCurrent(res.data.current);
      setWaiting(res.data.waiting);
      setCalled(res.data.called || []);
      setSkipped(res.data.skipped || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 3000);
    return () => clearInterval(interval);
  }, []);

  /* ===========================
     ADMIN: USERS
  =========================== */
  const fetchUsers = async () => {
    try {
      const res = await API.get("/api/users");
      setUsers(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
  if (user?.role === "admin") {
    fetchUsers();
    fetchQueue();   // ✅ ADD THIS
  }
}, [user]);


  const addUser = async () => {
    try {
      await API.post("/api/users", {
        username: newUser,
        password: newPassword,
        role: "operator",
      });
      setNewUser("");
      setNewPassword("");
      fetchUsers();
    } catch (err) {
      console.error(err);
    }
  };

  const deleteUser = async (id) => {
    try {
      await API.delete(`/api/users/${id}`);
      fetchUsers();
    } catch (err) {
      console.error(err);
    }
  };
  
  const fetchQueue = async () => {
  try {
    const res = await API.get("/api/queue");

    setPrefix(res.data.prefix);
    setTokenNumber(res.data.current_token_number);

  } catch (err) {
    console.error(err);
  }
};

const updateQueue = async () => {
  try {
    await API.post("/api/queue", {
      prefix,
      current_token_number: tokenNumber
    });

    alert("Queue updated successfully!");

  } catch (err) {
    console.error(err);
  }
};

  /* ===========================
     AUTH
  =========================== */
  const login = async () => {
  try {
    const res = await API.post("/api/login", {
      username,
      password
    });

    if (res.data.success) {
      setUser(res.data.user);
      localStorage.setItem(
        "user",
        JSON.stringify(res.data.user)
      );
      setError("");
    } else {
      setError("Login failed");
    }

  } catch (err) {
    setError("Invalid username or password");
  }
};

  /* ===========================
     TOKENS
  =========================== */
  const getToken = async () => {
    const res = await API.post("/api/tokens", { source: "counter" });
    alert("Token: " + res.data.token);
    fetchStatus();
  };

  const logout = () => {
    localStorage.removeItem("user");
    setUser(null);
    if (window.location.pathname !== "/") window.location.href = "/";
  };

  /* ===========================
     ROUTES
     /display   → customer TV screen (public, no login)
     /dashboard → admin statistics (admins only)
     /join      → virtual kiosk on the customer's phone (public)
     /qr        → full-screen "scan to join" QR code (public)
     /kiosk     → self-service ticket kiosk at the door (public)
  =========================== */
  const path = window.location.pathname;
  if (path === "/display") return <Display />;
  if (path === "/join") return <Join />;
  if (path === "/qr") return <QrPage />;
  if (path === "/kiosk") return <Kiosk />;

  if (path === "/dashboard" && user && user.role !== "admin") {
    return (
      <div style={{ textAlign: "center", marginTop: 80 }}>
        <h2>Access Denied</h2>
        <p>The dashboard is for administrators only.</p>
        <a href="/">Go back</a>
      </div>
    );
  }
  if (path === "/dashboard" && user?.role === "admin") {
    return <Dashboard user={user} onLogout={logout} />;
  }

  /* ===========================
     LOGIN UI
  =========================== */
  if (!user) {
  return (
    <div className="login-container">

      <div className="login-card">

        <div className="avatar">
          👤
        </div>

        <h1>Welcome Back</h1>
        <p>Login to continue to your account</p>

        <div className="input-group">
          <input
            type="text"
            placeholder="Username"
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>

        <div className="input-group">
          <input
            type="password"
            placeholder="Password"
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <div className="options">
          <label>
            <input type="checkbox" /> Remember Me
          </label>

          #
        </div>

        <button className="login-btn" onClick={login}>
          LOGIN
        </button>
        {error && (
          <div className="error-message">
            {error}
          </div>
        )}
      </div>

    </div>
  );
}

  /* ===========================
     OPERATOR → blue console
  =========================== */
  if (user.role === "operator") {
    return <OperatorConsole user={user} onLogout={logout} />;
  }
  /* ===========================
     MAIN UI
  =========================== */
  return (
    <div className="App">
      <h1>Smart Queue System</h1>

      <p>Logged in as: <b>{user.username}</b> ({user.role})</p>

      <button onClick={logout} className="logout">Logout</button>

      <button onClick={getToken}>Get Token</button>

      {/* ADMIN QUICK LINKS */}
      {user.role === "admin" && (
        <div className="action-buttons">
          <button onClick={() => (window.location.href = "/dashboard")}>
            📊 Open Dashboard
          </button>
          <button className="complete" onClick={() => window.open("/display", "_blank")}>
            📺 Customer Display
          </button>
          <button onClick={() => window.open("/qr", "_blank")}>
            📱 Mobile Join QR
          </button>
          <button onClick={() => window.open("/kiosk", "_blank")}>
            🖨️ Ticket Kiosk
          </button>
        </div>
      )}

      <hr />

      <h2>Now Serving: <span style={{ color: "green" }}>{current || "None"}</span></h2>

      <div className="queue-position">
        {waiting.length > 0
          ? `Next: ${waiting[0]} | Waiting: ${waiting.length}`
          : "No customers waiting"}
      </div>

      {/*<h3>Waiting Queue</h3>
      <ul>{waiting.map((t, i) => <li key={i}>{t}</li>)}</ul>*/}

      {/*<h3>Called Tokens</h3>
      <ul>{called.map((t, i) => <li key={i} style={{ color: "blue" }}>{t}</li>)}</ul>

      <h3>Skipped Tokens</h3>
      <ul>{skipped.map((t, i) => <li key={i} style={{ color: "orange" }}>{t}</li>)}</ul>*/}

      {/* ================= ADMIN PANEL ================= */}
{user.role === "admin" && (
  <div className="section">
    <h2>Admin Panel</h2>

    {/* ================= USERS ================= */}
    <div className="chart-card">
      <h3>Manage Operators</h3>

      <div style={{ marginBottom: 10 }}>
        <input
          placeholder="Username"
          value={newUser}
          onChange={(e) => setNewUser(e.target.value)}
          style={{ marginRight: 10 }}
        />

        <input
          type="password"
          placeholder="Password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          style={{ marginRight: 10 }}
        />

        <button onClick={addUser}>Add Operator</button>
      </div>

      <table>
        <thead>
          <tr>
            <th>Username</th>
            <th>Role</th>
            <th>Action</th>
          </tr>
        </thead>

        <tbody>
          {users.length === 0 ? (
            <tr>
              <td colSpan="3">No users available</td>
            </tr>
          ) : (
            users.map((u) => (
              <tr key={u.id}>
                <td>{u.username}</td>
                <td>{u.role}</td>
                <td>
                  <button
                    className="logout"
                    onClick={() => deleteUser(u.id)}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>

    {/* ================= QUEUE SETTINGS ================= */}
    <div className="chart-card">
      <h3>Queue Configuration</h3>

      <div style={{ marginBottom: 10 }}>
        <label>Prefix:</label>
        <br />
        <input
          value={prefix}
          onChange={(e) => setPrefix(e.target.value)}
          placeholder="Example: A"
        />
      </div>

      <div style={{ marginBottom: 10 }}>
        <label>Current Token Number:</label>
        <br />
        <input
          type="number"
          value={tokenNumber}
          onChange={(e) => setTokenNumber(e.target.value)}
        />
      </div>

      <button onClick={updateQueue}>Save Configuration</button>
    </div>

    {/* ================= SYSTEM OVERVIEW ================= */}
    <div className="chart-card">
      <h3>System Overview</h3>

      <p><strong>Waiting:</strong> {waiting.length}</p>
      <p><strong>Serving:</strong> {current || "None"}</p>
      <p><strong>Completed:</strong> {called.length}</p>
      <p><strong>Skipped:</strong> {skipped.length}</p>
    </div>
  </div>
)}

      <hr />

      <footer style={{ textAlign: "center", marginTop: 20 }}>
        © 2026 Smart Queue System | Developed by Momodou Lamin Manneh
      </footer>
    </div>
  );
}

export default App;