"use strict";

const crypto = require("crypto");
const util = require("util");
const pool = require("./db");
const scrypt = util.promisify(crypto.scrypt);

// Hashes a password with scrypt and a random salt; stored as "salt:hash".
async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = await scrypt(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}
// Checks a password against a stored "salt:hash" value.
async function verifyPassword(password, storedHash) {
  if (!storedHash) return false;
  const [salt, key] = storedHash.split(":");
  if (!salt || !key) return false;
  const derivedKey = await scrypt(password, salt, 64);
  return derivedKey.toString("hex") === key;
}
// Express middleware: lets the request through only with a valid Bearer session token.
async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Not logged in" });
  }
  const token = authHeader.split(" ")[1];
  try {
    const result = await pool.query(
      `SELECT u.user_id, u.email, u.username 
        FROM sessions s 
        JOIN users u ON s.user_id = u.user_id 
        WHERE s.token = $1`,
      [token],
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: "Not logged in" });
    }
    req.user = result.rows[0];
    req.token = token;
    next();
  } catch (error) {
    console.error("Auth middleware error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
}
module.exports = { hashPassword, verifyPassword, authenticate };
