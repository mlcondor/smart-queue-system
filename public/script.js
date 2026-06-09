let userRole = null;

// ✅ FORMAT TOKEN (FULLY FIXED ✅)
function formatToken(num) {
  // Convert to number safely
  const cleanNumber = Number(num);

  // If invalid, stop errors
  if (!cleanNumber || isNaN(cleanNumber)) {
    return "NUM-000";
  }

  return "NUM-" + String(cleanNumber).padStart(3, '0');
}

// ✅ LOGIN
function login() {
  const username = document.getElementById("username").value;
  const password = document.getElementById("password").value;

  fetch(`/login?username=${username}&password=${password}`)
    .then(res => {
      if (!res.ok) throw new Error();
      return res.json();
    })
    .then(data => {
      userRole = data.role;

      document.getElementById("loginSection").style.display = "none";
      document.getElementById("appSection").style.display = "block";

      alert("Logged in as: " + data.role);

      loadStatus();
    })
    .catch(() => {
      document.getElementById("error").innerText = "Invalid login";
    });
}

// ✅ SELECT TOKEN (SAFE + CLEAN ✅)
function selectToken() {
  fetch("/join")
    .then(res => res.json())
    .then(data => {

      console.log("RAW TOKEN FROM SERVER:", data.token); // ✅ debug

      const formatted = formatToken(data.token);

      document.getElementById("myToken").innerText = formatted;

      alert("Your token: " + formatted);

      loadStatus();
    })
    .catch(() => {
      alert("Error: Could not get token");
    });
}

// ✅ CALL NEXT
function callNext() {
  if (userRole !== "admin" && userRole !== "operator") {
    alert("Access denied!");
    return;
  }

  fetch("/next")
    .then(res => res.text())
    .then(data => {
      alert(data);
      loadStatus();
    });
}

// ✅ LOAD STATUS (SAFE ✅)
function loadStatus() {
  fetch("/status")
    .then(res => res.json())
    .then(data => {

      // ✅ Current token
      document.getElementById("current").innerText =
        data.current ? formatToken(data.current) : "None";

      // ✅ Waiting list
      if (data.waiting && data.waiting.length > 0) {
        const formattedWaiting = data.waiting.map(num => formatToken(num));
        document.getElementById("waiting").innerText =
          formattedWaiting.join(", ");
      } else {
        document.getElementById("waiting").innerText = "";
      }
    })
    .catch(() => {
      console.log("Error loading status");
    });
}

// ✅ AUTO UPDATE
setInterval(loadStatus, 2000);
