/* ==========================================================
   SQTMS — Automated API tests (Node.js built-in test runner)

   Run (backend must be running on port 5000):
     npm test   (from the project folder)

   NOTE: these tests create tokens and two temporary operator
   accounts (removed at the end). Run them against a test copy
   of the database, not live branch data.
========================================================== */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

const BASE = process.env.API_URL || "http://localhost:5000";
const OP_A = "test_op_a";
const OP_B = "test_op_b";
const PASS = "Test@1234";

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  return { status: res.status, data };
}

const post = (p, b) => call("POST", p, b);
const get = (p) => call("GET", p);

async function userId(name) {
  const { data } = await get("/api/users");
  return data.find((u) => u.username === name)?.id;
}

before(async () => {
  for (const u of [OP_A, OP_B]) {
    const id = await userId(u);
    if (id) await call("DELETE", `/api/users/${id}`);
    await post("/api/users", { username: u, password: PASS, role: "operator" });
  }
});

after(async () => {
  for (const u of [OP_A, OP_B]) {
    const id = await userId(u);
    if (id) await call("DELETE", `/api/users/${id}`);
  }
});

/* ---------------- Authentication ---------------- */
test("TC-01 Login with valid credentials returns the user and role", async () => {
  const r = await post("/api/login", { username: OP_A, password: PASS });
  assert.equal(r.status, 200);
  assert.equal(r.data.success, true);
  assert.equal(r.data.user.username, OP_A);
  assert.equal(r.data.user.role, "operator");
  assert.equal(r.data.user.password_hash, undefined, "hash must never be returned");
});

test("TC-02 Login with wrong password is rejected (401)", async () => {
  const r = await post("/api/login", { username: OP_A, password: "wrong" });
  assert.equal(r.status, 401);
});

test("TC-03 Login with unknown username is rejected (401)", async () => {
  const r = await post("/api/login", { username: "no_such_user_xyz", password: PASS });
  assert.equal(r.status, 401);
});

test("TC-04 Adding a user with missing fields is refused", async () => {
  const r = await post("/api/users", { username: "", password: "" });
  assert.equal(r.data.success, false);
});

/* ---------------- Token issuing ---------------- */
test("TC-05 Issued tokens follow the PREFIX-NNN format and are sequential", async () => {
  const t1 = (await post("/api/tokens")).data.token;
  const t2 = (await post("/api/tokens")).data.token;
  assert.match(t1, /^[A-Z]+-\d{3,}$/);
  const n1 = Number(t1.split("-")[1]);
  const n2 = Number(t2.split("-")[1]);
  assert.equal(n2, n1 + 1);
});

test("TC-06 A new token appears at the end of the waiting queue", async () => {
  const t = (await post("/api/tokens")).data.token;
  const s = (await get("/api/status")).data;
  assert.equal(s.waiting[s.waiting.length - 1], t);
});

test("TC-07 20 simultaneous token requests produce 20 unique numbers", async () => {
  const results = await Promise.all(
    Array.from({ length: 20 }, () => post("/api/tokens"))
  );
  const tokens = results.map((r) => r.data.token);
  assert.equal(new Set(tokens).size, 20);
});

/* ---------------- Serving workflow ---------------- */
test("TC-08 Call Next gives the oldest waiting token to the operator and counter", async () => {
  const before = (await get("/api/status")).data;
  const r = await post("/api/tokens/next", { operator: OP_A, counter: 1 });
  assert.equal(r.data.current, before.waiting[0]);
  const s = (await get(`/api/status?operator=${OP_A}`)).data;
  assert.equal(s.mine, r.data.current);
  const row = s.serving.find((x) => x.token === r.data.current);
  assert.equal(row.operator, OP_A);
  assert.equal(row.counter, 1);
});

test("TC-09 Two operators serve different customers at the same time", async () => {
  const a = (await get(`/api/status?operator=${OP_A}`)).data.mine;
  const b = (await post("/api/tokens/next", { operator: OP_B, counter: 2 })).data.current;
  assert.notEqual(a, b);
  const sA = (await get(`/api/status?operator=${OP_A}`)).data;
  assert.equal(sA.mine, a, "operator A's customer must not be completed by B");
});

test("TC-10 Complete finishes the customer, counts it, and calls the next one", async () => {
  const s0 = (await get(`/api/status?operator=${OP_A}`)).data;
  const r = await post("/api/tokens/complete", { operator: OP_A, counter: 1 });
  const s1 = (await get(`/api/status?operator=${OP_A}`)).data;
  assert.equal(s1.myServedToday, s0.myServedToday + 1);
  assert.ok(s1.called.includes(s0.mine));
  assert.equal(s1.mine, r.data.next);
});

test("TC-11 Skip marks the customer as skipped and calls the next one", async () => {
  const skipped = (await get(`/api/status?operator=${OP_A}`)).data.mine;
  const r = await post("/api/tokens/skip", { operator: OP_A, counter: 1 });
  const s = (await get(`/api/status?operator=${OP_A}`)).data;
  assert.ok(s.skipped.includes(skipped));
  assert.equal(s.mine, r.data.current);
  assert.notEqual(r.data.current, skipped);
});

test("TC-12 Recall brings back the last skipped customer", async () => {
  const s0 = (await get(`/api/status?operator=${OP_A}`)).data;
  const lastSkipped = s0.skipped[0];
  const r = await post("/api/tokens/recall", { operator: OP_A, counter: 1 });
  assert.equal(r.data.token, lastSkipped);
  const s1 = (await get(`/api/status?operator=${OP_A}`)).data;
  assert.equal(s1.mine, lastSkipped);
  assert.ok(s1.waiting.includes(s0.mine), "interrupted customer returns to the queue");
});

test("TC-13 Two operators pressing Call Next at once never get the same token", async () => {
  const [a, b] = await Promise.all([
    post("/api/tokens/next", { operator: OP_A, counter: 1 }),
    post("/api/tokens/next", { operator: OP_B, counter: 2 }),
  ]);
  assert.ok(a.data.current && b.data.current);
  assert.notEqual(a.data.current, b.data.current);
});

/* ---------------- Dashboard ---------------- */
test("TC-14 Dashboard returns totals and per-operator statistics", async () => {
  const d = (await get("/api/dashboard?range=today")).data;
  assert.equal(d.range, "today");
  for (const k of ["issued", "served", "skipped", "waiting", "serving"]) {
    assert.equal(typeof d.totals[k], "number", `totals.${k}`);
  }
  const a = d.operators.find((o) => o.operator === OP_A);
  assert.ok(a, "test operator listed");
  assert.ok(a.served >= 1);
  assert.ok(Array.isArray(d.trend));
  assert.ok(Array.isArray(d.recent));
});

test("TC-15 Dashboard falls back to 'today' for an invalid period", async () => {
  const d = (await get("/api/dashboard?range=yesterday';DROP TABLE tokens;--")).data;
  assert.equal(d.range, "today");
});

test("TC-16 Deleting an operator removes the account", async () => {
  const name = "test_tmp_delete";
  await post("/api/users", { username: name, password: PASS, role: "operator" });
  const id = await userId(name);
  assert.ok(id);
  await call("DELETE", `/api/users/${id}`);
  assert.equal(await userId(name), undefined);
});

/* ---------------- Virtual kiosk (QR code join) ---------------- */
test("TC-27 Join code endpoint returns a code and when it changes", async () => {
  const r = await get("/api/join-code");
  assert.equal(r.status, 200);
  assert.equal(typeof r.data.code, "string");
  assert.ok(r.data.code.length >= 8);
  assert.ok(r.data.expiresInSec > 0 && r.data.expiresInSec <= r.data.windowSec);
  assert.ok(Array.isArray(r.data.lanHosts));
});

test("TC-28 Joining by phone without a valid QR code is refused (403)", async () => {
  const none = await post("/api/tokens", { source: "mobile" });
  assert.equal(none.status, 403);
  const fake = await post("/api/tokens", { source: "mobile", code: "0000000000" });
  assert.equal(fake.status, 403);
});

test("TC-29 Joining by phone with the current QR code issues a mobile token", async () => {
  const { code } = (await get("/api/join-code")).data;
  const r = await post("/api/tokens", { source: "mobile", code });
  assert.equal(r.status, 200);
  assert.equal(r.data.source, "mobile");
  assert.match(r.data.token, /^[A-Za-z]+-\d{3,}$/);
  assert.ok(r.data.id > 0);
  const s = (await get("/api/status")).data;
  assert.ok(s.waiting.includes(r.data.token), "phone token is in the same queue");
});

test("TC-30 Kiosk and phone tokens share one queue in arrival order", async () => {
  const { code } = (await get("/api/join-code")).data;
  const k = (await post("/api/tokens")).data;
  const m = (await post("/api/tokens", { source: "mobile", code })).data;
  const tk = (await get(`/api/tickets/${k.id}`)).data;
  const tm = (await get(`/api/tickets/${m.id}`)).data;
  assert.equal(tk.status, "waiting");
  assert.equal(tm.position, tk.position + 1, "phone customer is right behind kiosk customer");
  assert.ok(tm.estimatedWaitSec > 0);
});

test("TC-31 Ticket status for an unknown ticket returns 404", async () => {
  const r = await get("/api/tickets/999999999");
  assert.equal(r.status, 404);
});

test("TC-32 Dashboard reports tokens issued by kiosk and by phone", async () => {
  const d = (await get("/api/dashboard?range=today")).data;
  assert.equal(typeof d.totals.issuedKiosk, "number");
  assert.equal(typeof d.totals.issuedMobile, "number");
  assert.ok(d.totals.issuedMobile >= 2);
});

/* ---------------- Self-service ticket kiosk ---------------- */
test("TC-33 The ticket kiosk issues a token recorded as source kiosk", async () => {
  const r = await post("/api/tokens", { source: "kiosk" });
  assert.equal(r.status, 200);
  assert.equal(r.data.source, "kiosk");
  const t = (await get(`/api/tickets/${r.data.id}`)).data;
  assert.equal(t.token, r.data.token);
  assert.equal(t.status, "waiting");
  assert.ok(t.position >= 1, "a printed ticket can show the place in the queue");
});

test("TC-34 Tokens issued by staff are recorded as source counter", async () => {
  const r = await post("/api/tokens", { source: "counter" });
  assert.equal(r.status, 200);
  assert.equal(r.data.source, "counter");
});

test("TC-35 An unknown source is treated as the kiosk and needs no join code", async () => {
  const r = await post("/api/tokens", { source: "something-else" });
  assert.equal(r.status, 200);
  assert.equal(r.data.source, "kiosk");
});

test("TC-36 Dashboard counts kiosk, staff and phone tokens separately", async () => {
  const before = (await get("/api/dashboard?range=today")).data.totals;
  await post("/api/tokens", { source: "kiosk" });
  await post("/api/tokens", { source: "counter" });
  const after = (await get("/api/dashboard?range=today")).data.totals;
  assert.equal(after.issuedKiosk, before.issuedKiosk + 1);
  assert.equal(after.issuedCounter, before.issuedCounter + 1);
  assert.equal(after.issuedMobile, before.issuedMobile);
  assert.equal(after.issued, before.issued + 2);
});
