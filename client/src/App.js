import React, { useState, useEffect } from "react";
import API from "./api";
import "./App.css";
import Display from "./Display";

function App() {
  const [user, setUser] = useState(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const [current, setCurrent] = useState(null);
  const [waiting, setWaiting] = useState([]);
  const [called, setCalled] = useState([]);

  /* ===========================
     VOICE FUNCTION
  =========================== */
  function speakToken(token) {
    window.speechSynthesis.cancel();

    const message = new SpeechSynthesisUtterance(
      `Token ${token}, please proceed`
    );

    message.lang = "en-GB";
    message.rate = 0.9;
    message.pitch = 1;

    window.speechSynthesis.speak(message);
  }

  /* ===========================
    LOAD USER
  =========================== */
  useEffect(() => {
    const savedUser = localStorage.getItem("user");

    if (savedUser) {
      setUser(JSON.parse(savedUser));
    }
  }, []);

  /* ===========================
     FETCH STATUS
  =========================== */
  const fetchStatus = async () => {
    try {
      const res = await API.get("/api/status");

      setCurrent(res.data.current);
      setWaiting(res.data.waiting);
      setCalled(res.data.called || []);

    } catch (error) {
      console.error(error);
    }
  };

  /* ===========================
     AUTO REFRESH
  =========================== */
  useEffect(() => {
    fetchStatus();

    const interval = setInterval(fetchStatus, 3000);
    return () => clearInterval(interval);
  }, []);
const path = window.location.pathname;

if (path === "/display") {
  const savedUser = localStorage.getItem("user");

  if (!savedUser) {
    return <h2 style={{ textAlign: "center" }}>Access Denied</h2>;
  }

  const parsedUser = JSON.parse(savedUser);

  if (parsedUser.role !== "admin") {
    return <h2 style={{ textAlign: "center" }}>Access Denied</h2>;
  }

  return <Display />;
}
  /* ===========================
     LOGIN
  =========================== */
  const login = async () => {
    try {
      const res = await API.post("/api/login", {
        username,
        password,
      });

      if (res.data.success) {
        setUser(res.data.user);
        localStorage.setItem("user", JSON.stringify(res.data.user));
        alert("Login successful!");
      } else {
        alert("Login failed");
      }
    } catch (err) {
      console.error(err);
      alert("Invalid credentials");
    }
  };

  /* ===========================
     LOGOUT
  =========================== */
  const logout = () => {
    localStorage.removeItem("user");
    setUser(null);
  };

  /* ===========================
     CREATE TOKEN
  =========================== */
  const getToken = async () => {
    try {
      const res = await API.post("/api/tokens");
      alert("Token: " + res.data.token);
      fetchStatus();
    } catch (error) {
      console.error(error);
    }
  };

  /* ===========================
     CALL NEXT
  =========================== */
  const callNext = async () => {
    try {
      const res = await API.post("/api/tokens/next");

      if (res.data.current) {
        setCurrent(res.data.current);
        speakToken(res.data.current);
      } else {
        alert(res.data.message);
      }

      fetchStatus();

    } catch (error) {
      console.error(error);
    }
  };

  /* ===========================
     LOGIN UI
  =========================== */
  if (!user) {
    return (
      <div className="App login-box">
        <h2>Login</h2>

        <input
          type="text"
          placeholder="Username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />

        <br /><br />

        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        <br /><br />

        <button onClick={login}>Login</button>
      </div>
    );
  }

  /* ===========================
     MAIN APP UI
  =========================== */
  return (
    <div className="App">
      <h1>Smart Queue System</h1>

      <p>
        👤 Logged in as: <b>{user.username}</b> ({user.role})
      </p>

      <button onClick={logout} className="logout">
        Logout
      </button>

      <div style={{ marginTop: 10 }}>
        <button onClick={getToken}>Get Token</button>

        {user.role === "operator" && (
          <button onClick={callNext} style={{ marginLeft: 10 }}>
            Call Next
          </button>
        )}
      </div>

      <hr />

      {/* CURRENT */}
      <h2>
        Now Serving:{" "}
        <span style={{ color: "green" }}>
          {current || "None"}
        </span>
      </h2>

      {/* WAITING */}
      <h3>Waiting Queue:</h3>

      {waiting.length === 0 ? (
        <p>No customers waiting</p>
      ) : (
        <ul>
          {waiting.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}

      {/* CALLED */}
      <h3>Called Tokens:</h3>

      {called.length === 0 ? (
        <p>No called tokens</p>
      ) : (
        <ul>
          {called.map((t, i) => (
            <li key={i} style={{ color: "blue" }}>
              {t}
            </li>
          ))}
        </ul>
      )}

      {/* FOOTNOTE */}
      <hr />

      <footer style={{
        marginTop: "20px",
        padding: "10px",
        fontSize: "14px",
        color: "#555",
        textAlign: "center"
      }}>
        © 2026 Smart Queue System | Developed by Momodou Lamin Manneh
      </footer>

    </div>
  );
}

export default App;