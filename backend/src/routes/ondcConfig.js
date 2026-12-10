const crypto = require("node:crypto");
const express = require("express");
const OndcConfig = require("../models/OndcConfig");
const { encryptApiKey } = require("../utils/apiKeyVault");

const CONFIG_ID = "default";
const ALLOWED_FIELDS = [
  "environment", "subscriberId", "uniqueKeyId", "gatewayUrl", "callbackUrl",
  "signingPrivateKey", "encryptionPrivateKey"
];
const SECRET_FIELDS = {
  signingPrivateKey: { prefix: "signingPrivateKey", keyType: "ed25519" },
  encryptionPrivateKey: { prefix: "encryptionPrivateKey", keyType: "x25519" }
};
const CONFIG_SELECT = [
  "+signingPrivateKeyCiphertext +signingPrivateKeyIv +signingPrivateKeyAuthTag",
  "+encryptionPrivateKeyCiphertext +encryptionPrivateKeyIv +encryptionPrivateKeyAuthTag"
].join(" ");
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const X25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b656e04220420", "hex");

function createOndcConfigRouter({
  getConfig = () => OndcConfig.findOne({ configId: CONFIG_ID }).select(CONFIG_SELECT).lean(),
  saveConfig = values => OndcConfig.findOneAndUpdate(
    { configId: CONFIG_ID },
    { $set: values, $setOnInsert: { configId: CONFIG_ID } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  ).select(CONFIG_SELECT).lean()
} = {}) {
  const router = express.Router();

  router.get("/config", async (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    try {
      return res.json(shapeConfig(await getConfig()));
    } catch (error) {
      return next(error);
    }
  });

  router.put("/config", async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    if (Object.keys(body).some(field => !ALLOWED_FIELDS.includes(field))) {
      return res.status(400).json({ message: "Only ONDC environment, endpoint metadata, and private keys can be saved." });
    }

    const environment = typeof body.environment === "string" ? body.environment : "";
    if (!["preprod", "production"].includes(environment)) {
      return res.status(400).json({ message: "Choose the ONDC pre-production or production environment." });
    }

    const subscriberId = typeof body.subscriberId === "string" ? body.subscriberId.trim() : "";
    if (!/^[A-Za-z0-9][A-Za-z0-9.-]{0,253}$/.test(subscriberId)) {
      return res.status(400).json({ message: "Enter a valid ONDC subscriber ID." });
    }
    const uniqueKeyId = typeof body.uniqueKeyId === "string" ? body.uniqueKeyId.trim() : "";
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(uniqueKeyId)) {
      return res.status(400).json({ message: "Enter a valid ONDC unique key ID." });
    }

    const gatewayUrl = normalizeHttpsUrl(body.gatewayUrl);
    if (!gatewayUrl) return res.status(400).json({ message: "Gateway URL must be a valid HTTPS URL without credentials or query parameters." });
    const callbackUrl = normalizeHttpsUrl(body.callbackUrl);
    if (!callbackUrl) return res.status(400).json({ message: "Callback URL must be a valid HTTPS URL without credentials or query parameters." });

    const values = { environment, subscriberId, uniqueKeyId, gatewayUrl, callbackUrl };
    for (const [field, { prefix, keyType }] of Object.entries(SECRET_FIELDS)) {
      if (!Object.prototype.hasOwnProperty.call(body, field)) continue;
      if (typeof body[field] !== "string") {
        return res.status(400).json({ message: `${field} must be text.` });
      }
      const privateKey = body[field].trim();
      if (!privateKey || privateKey.length > 16384) {
        return res.status(400).json({ message: `${field} must be a valid ${keyType.toUpperCase()} PEM or ONDC base64 private key no longer than 16384 characters.` });
      }
      const normalizedPrivateKey = normalizePrivateKey(privateKey, keyType);
      if (!normalizedPrivateKey) {
        return res.status(400).json({ message: `${field} must be a valid ${keyType.toUpperCase()} PEM or ONDC base64 private key.` });
      }
      try {
        const encrypted = encryptApiKey(normalizedPrivateKey);
        values[`${prefix}Ciphertext`] = encrypted.apiKeyCiphertext;
        values[`${prefix}Iv`] = encrypted.apiKeyIv;
        values[`${prefix}AuthTag`] = encrypted.apiKeyAuthTag;
      } catch (error) {
        if (error.code === "API_KEY_VAULT_UNAVAILABLE") {
          return res.status(503).json({ message: "Secure credential storage is unavailable. Check permissions for backend/.private." });
        }
        return next(error);
      }
    }

    try {
      const current = await getConfig();
      const credentialsChanged = Object.prototype.hasOwnProperty.call(body, "signingPrivateKey")
        || Object.prototype.hasOwnProperty.call(body, "encryptionPrivateKey");
      const identityChanged = current && (
        current.environment !== environment
        || current.subscriberId !== subscriberId
        || current.uniqueKeyId !== uniqueKeyId
        || current.callbackUrl !== callbackUrl
      );
      if (identityChanged || credentialsChanged) {
        Object.assign(values, {
          signingPublicKey: "",
          encryptionPublicKey: "",
          keyGeneratedAt: null,
          subscriptionStatus: "not_started",
          subscriptionRequestId: "",
          subscriptionResponseMessage: "",
          subscriptionSubmittedAt: null
        });
      }
      return res.json(shapeConfig(await saveConfig(values)));
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

function normalizePrivateKey(value, expectedType) {
  try {
    let key;
    if (/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(value)) {
      key = crypto.createPrivateKey(value);
    } else {
      const raw = decodeBase64(value);
      if (!raw) return null;
      if (expectedType === "ed25519" && (raw.length === 32 || raw.length === 64)) {
        key = crypto.createPrivateKey({
          key: Buffer.concat([ED25519_PKCS8_PREFIX, raw.subarray(0, 32)]),
          format: "der",
          type: "pkcs8"
        });
        if (raw.length === 64) {
          const publicKey = crypto.createPublicKey(key).export({ format: "der", type: "spki" }).subarray(-32);
          if (!crypto.timingSafeEqual(publicKey, raw.subarray(32))) return null;
        }
      } else {
        const der = expectedType === "x25519" && raw.length === 32
          ? Buffer.concat([X25519_PKCS8_PREFIX, raw])
          : raw;
        key = crypto.createPrivateKey({ key: der, format: "der", type: "pkcs8" });
      }
    }
    if (key.asymmetricKeyType !== expectedType) return null;
    return key.export({ format: "pem", type: "pkcs8" });
  } catch {
    return null;
  }
}

function decodeBase64(value) {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) return null;
  const decoded = Buffer.from(value, "base64");
  return decoded.toString("base64") === value ? decoded : null;
}

function normalizeHttpsUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password || url.search || url.hash) return "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}

function shapeConfig(config) {
  if (!config) {
    return {
      configured: false,
      environment: "preprod",
      subscriberId: "",
      uniqueKeyId: "",
      gatewayUrl: "",
      callbackUrl: "",
      signingPrivateKeyConfigured: false,
      encryptionPrivateKeyConfigured: false,
      signingPublicKey: "",
      encryptionPublicKey: "",
      keyGeneratedAt: null,
      subscriptionStatus: "not_started",
      subscriptionRequestId: "",
      subscriptionResponseMessage: "",
      subscriptionSubmittedAt: null
    };
  }
  return {
    configured: true,
    environment: config.environment,
    subscriberId: config.subscriberId,
    uniqueKeyId: config.uniqueKeyId,
    gatewayUrl: config.gatewayUrl,
    callbackUrl: config.callbackUrl,
    signingPrivateKeyConfigured: Boolean(config.signingPrivateKeyCiphertext),
    encryptionPrivateKeyConfigured: Boolean(config.encryptionPrivateKeyCiphertext),
    signingPublicKey: config.signingPublicKey || "",
    encryptionPublicKey: config.encryptionPublicKey || "",
    keyGeneratedAt: config.keyGeneratedAt || null,
    subscriptionStatus: config.subscriptionStatus || "not_started",
    subscriptionRequestId: config.subscriptionRequestId || "",
    subscriptionResponseMessage: config.subscriptionResponseMessage || "",
    subscriptionSubmittedAt: config.subscriptionSubmittedAt || null,
    updatedAt: config.updatedAt
  };
}

module.exports = { createOndcConfigRouter, shapeConfig };
