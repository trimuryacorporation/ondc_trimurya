const crypto = require("node:crypto");

const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };
const HASH_BYTES = 64;

function hashPassword(password) {
  if (typeof password !== "string" || password.length < 8 || password.length > 256) {
    throw new Error("Password must be between 8 and 256 characters.");
  }
  const salt = crypto.randomBytes(16).toString("base64url");
  const hash = crypto.scryptSync(password, salt, HASH_BYTES, SCRYPT_OPTIONS).toString("base64url");
  return `scrypt$16384$8$1$${salt}$${hash}`;
}

function verifyPassword(password, encodedHash) {
  if (typeof password !== "string" || typeof encodedHash !== "string") return false;
  const parts = encodedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt" || parts[1] !== "16384" || parts[2] !== "8" || parts[3] !== "1") return false;
  try {
    const expected = Buffer.from(parts[5], "base64url");
    const actual = crypto.scryptSync(password, parts[4], expected.length, SCRYPT_OPTIONS);
    return expected.length === HASH_BYTES && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

module.exports = { hashPassword, verifyPassword };
