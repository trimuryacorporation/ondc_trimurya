const crypto = require("node:crypto");
const express = require("express");
const Rider = require("./models/Rider");
const AdminUser = require("./models/AdminUser");
const RiderCredential = require("./models/RiderCredential");
const { verifyPassword } = require("./utils/passwordHash");

const COOKIE_NAME = "trimurya_admin_session";
const RIDER_COOKIE_NAME = "trimurya_rider_session";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const RIDER_PROFILE_FIELDS = ["panNumber", "paymentMethod", "upiId", "bankAccountNumber", "bankIfsc"];
const RIDER_PROFILE_SELECT = RIDER_PROFILE_FIELDS.map(field => `+${field}`).join(" ");

function createAdminAuth({
  findAdminByUserId = userId => AdminUser.findOne({ userId }).select("+passwordHash").lean()
} = {}) {
  const router = express.Router();
  const sessions = new Map();

  router.post("/login", async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!userId || !password) {
      return res.status(401).json({ message: "Invalid user ID or password." });
    }

    try {
      const admin = await findAdminByUserId(userId);
      if (!admin || !verifyPassword(password, admin.passwordHash)) {
        return res.status(401).json({ message: "Invalid user ID or password." });
      }

      const token = crypto.randomBytes(32).toString("base64url");
      const expiresAt = Date.now() + SESSION_TTL_MS;
      sessions.set(token, { userId: admin.userId, expiresAt });
      setSessionCookie(res, token, SESSION_TTL_MS, COOKIE_NAME);
      return res.json({ user: { id: admin.userId }, expiresAt });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/session", (req, res) => {
    res.set("Cache-Control", "no-store");
    const session = getSession(req, sessions, COOKIE_NAME);
    if (!session) return res.status(401).json({ message: "Admin login required." });
    return res.json({ user: { id: session.userId }, expiresAt: session.expiresAt });
  });

  router.post("/logout", (req, res) => {
    res.set("Cache-Control", "no-store");
    const token = getCookie(req, COOKIE_NAME);
    if (token) sessions.delete(token);
    clearSessionCookie(res, COOKIE_NAME);
    return res.status(204).end();
  });

  function requireAdmin(req, res, next) {
    res.set("Cache-Control", "no-store");
    const session = getSession(req, sessions, COOKIE_NAME);
    if (!session) return res.status(401).json({ message: "Admin login required." });
    req.admin = { userId: session.userId };
    return next();
  }

  return { router, requireAdmin };
}

function createRiderAuth({
  findRiderCredentialByPhone = phone => RiderCredential.findOne({ phoneNormalized: phone }).select("+passwordHash").lean(),
  findRiderByCode = code => Rider.findOne({ code }).select("code name phone area").lean(),
  findRiderProfileByCode = code => Rider.findOne({ code }).select(RIDER_PROFILE_SELECT).lean(),
  updateRiderProfileByCode = (code, updates) => Rider.findOneAndUpdate({ code }, { $set: updates }, { new: true, runValidators: true }).select(RIDER_PROFILE_SELECT).lean()
} = {}) {
  const router = express.Router();
  const sessions = new Map();

  function requireRider(req, res, next) {
    res.set("Cache-Control", "no-store");
    const session = getSession(req, sessions, RIDER_COOKIE_NAME);
    if (!session) return res.status(401).json({ message: "Rider login required." });
    req.rider = { code: session.riderCode, name: session.name };
    return next();
  }

  router.get("/profile", async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const session = getSession(req, sessions, RIDER_COOKIE_NAME);
    if (!session) return res.status(401).json({ message: "Rider login required." });
    try {
      const rider = await findRiderProfileByCode(session.riderCode);
      if (!rider) return res.status(404).json({ message: "Rider profile not found." });
      return res.json(shapeRiderProfile(rider));
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/profile", async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const session = getSession(req, sessions, RIDER_COOKIE_NAME);
    if (!session) return res.status(401).json({ message: "Rider login required." });

    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const fields = Object.keys(body);
    if (!fields.length || fields.some(field => !RIDER_PROFILE_FIELDS.includes(field))) {
      return res.status(400).json({ message: "Provide only PAN number, payment method, UPI ID, bank account number, or IFSC code." });
    }

    const updates = {};
    const maxLengths = { panNumber: 10, paymentMethod: 4, upiId: 150, bankAccountNumber: 18, bankIfsc: 11 };
    for (const field of fields) {
      if (typeof body[field] !== "string") return res.status(400).json({ message: `${field} must be text.` });
      updates[field] = body[field].trim();
      if (updates[field].length > maxLengths[field]) return res.status(400).json({ message: `${field} is too long.` });
    }

    if (updates.paymentMethod && !["upi", "bank"].includes(updates.paymentMethod)) {
      return res.status(400).json({ message: "Choose UPI or bank account as your payment method." });
    }
    if (updates.panNumber) {
      updates.panNumber = updates.panNumber.toUpperCase();
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(updates.panNumber)) {
        return res.status(400).json({ message: "Enter a valid 10-character PAN number." });
      }
    }
    if (updates.upiId && !/^[^\s@]+@[^\s@]+$/.test(updates.upiId)) {
      return res.status(400).json({ message: "Enter a valid UPI ID." });
    }
    if (updates.bankAccountNumber && !/^[0-9]{6,18}$/.test(updates.bankAccountNumber)) {
      return res.status(400).json({ message: "Enter a bank account number with 6 to 18 digits." });
    }
    if (updates.bankIfsc) {
      updates.bankIfsc = updates.bankIfsc.toUpperCase();
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(updates.bankIfsc)) {
        return res.status(400).json({ message: "Enter a valid 11-character IFSC code." });
      }
    }
    if (updates.paymentMethod === "upi") {
      updates.bankAccountNumber = "";
      updates.bankIfsc = "";
    } else if (updates.paymentMethod === "bank") {
      updates.upiId = "";
    }

    try {
      const rider = await updateRiderProfileByCode(session.riderCode, updates);
      if (!rider) return res.status(404).json({ message: "Rider profile not found." });
      return res.json(shapeRiderProfile(rider));
    } catch (error) {
      return next(error);
    }
  });

  router.post("/login", async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const enteredPhone = typeof req.body?.userId === "string" ? normalizePhone(req.body.userId) : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!/^[0-9]{10}$/.test(enteredPhone) || !password) {
      return res.status(401).json({ message: "Mobile number or password is incorrect." });
    }

    try {
      const credential = await findRiderCredentialByPhone(enteredPhone);
      if (!credential || !verifyPassword(password, credential.passwordHash)) {
        return res.status(401).json({ message: "Mobile number or password is incorrect." });
      }
      const rider = await findRiderByCode(credential.riderCode);
      if (!rider) return res.status(404).json({ message: "No rider profile is registered for this mobile number." });
      const token = crypto.randomBytes(32).toString("base64url");
      const expiresAt = Date.now() + SESSION_TTL_MS;
      const session = {
        userId: rider.phone || enteredPhone,
        riderCode: rider.code,
        name: rider.name,
        area: rider.area,
        expiresAt
      };
      sessions.set(token, session);
      setSessionCookie(res, token, SESSION_TTL_MS, RIDER_COOKIE_NAME);
      return res.json({ user: { id: session.userId, riderCode: session.riderCode, name: session.name, area: session.area }, expiresAt });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/session", (req, res) => {
    res.set("Cache-Control", "no-store");
    const session = getSession(req, sessions, RIDER_COOKIE_NAME);
    if (!session) return res.status(401).json({ message: "Rider login required." });
    return res.json({ user: { id: session.userId, riderCode: session.riderCode, name: session.name, area: session.area }, expiresAt: session.expiresAt });
  });

  router.post("/logout", (req, res) => {
    res.set("Cache-Control", "no-store");
    const token = getCookie(req, RIDER_COOKIE_NAME);
    if (token) sessions.delete(token);
    clearSessionCookie(res, RIDER_COOKIE_NAME);
    return res.status(204).end();
  });

  return { router, requireRider };
}

function normalizePhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
}

function shapeRiderProfile(rider) {
  return {
    panNumber: rider.panNumber || "",
    paymentMethod: rider.paymentMethod === "bank" ? "bank" : "upi",
    upiId: rider.upiId || "",
    bankAccountNumber: rider.bankAccountNumber || "",
    bankIfsc: rider.bankIfsc || ""
  };
}

function getSession(req, sessions, cookieName) {
  const token = getCookie(req, cookieName);
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return session;
}

function getCookie(req, name) {
  const prefix = `${name}=`;
  const cookie = (req.headers.cookie || "").split(";").map(value => value.trim()).find(value => value.startsWith(prefix));
  return cookie ? cookie.slice(prefix.length) : "";
}

function setSessionCookie(res, token, maxAgeMs, cookieName) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${cookieName}=${token}; HttpOnly; SameSite=Lax; Path=/api; Max-Age=${Math.floor(maxAgeMs / 1000)}${secure}`);
}

function clearSessionCookie(res, cookieName) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${cookieName}=; HttpOnly; SameSite=Lax; Path=/api; Max-Age=0${secure}`);
}

module.exports = { createAdminAuth, createRiderAuth, normalizePhone };
