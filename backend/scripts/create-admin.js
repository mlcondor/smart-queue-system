/* Creates (or resets) an admin account.
   Usage:  npm run create-admin -- <username> <password>
   Example: npm run create-admin -- admin MyStrongPass123 */
require("dotenv").config();
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");

(async () => {
  const [username, password] = process.argv.slice(2);
  if (!username || !password) {
    console.error("Usage: npm run create-admin -- <username> <password>");
    process.exit(1);
  }
  const db = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "smart_queue_db",
  });
  const hash = await bcrypt.hash(password, 10);
  await db.query(
    `INSERT INTO users (username, password_hash, role) VALUES (?, ?, 'admin')
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), role = 'admin'`,
    [username, hash]
  );
  console.log(`Admin "${username}" is ready.`);
  await db.end();
})().catch((err) => {
  console.error("Could not create admin:", err.message);
  process.exit(1);
});
