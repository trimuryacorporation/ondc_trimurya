const crypto = require("node:crypto");
const express = require("express");
const OndcConfig = require("../models/OndcConfig");
const { decryptApiKey, encryptApiKey } = require("../utils/apiKeyVault");
const { shapeConfig } = require("./ondcConfig");

const CONFIG_ID = "default";
const CONFIG_SELECT = [
  "+signingPrivateKeyCiphertext +signingPrivateKeyIv +signingPrivateKeyAuthTag",
  "+encryptionPrivateKeyCiphertext +encryptionPrivateKeyIv +encryptionPrivateKeyAuthTag"
].join(" ");
const PREPROD_SUBSCRIBE_URL = "https://preprod.registry.ondc.org/ondc/subscribe";
const ALLOWED_DOMAINS = new Set(["ONDC:LOG10", "ONDC:LOG11"]);

function createOndcOnboardingRouter({
  getConfig = () => OndcConfig.findOne({ configId: CONFIG_ID }).select(CONFIG_SELECT).lean(),
  saveConfig = values => OndcConfig.findOneAndUpdate(
    { configId: CONFIG_ID },
    { $set: values, $setOnInsert: { configId: CONFIG_ID } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  ).select(CONFIG_SELECT).lean(),
  claimSubscription = ({ requestId, submittedAt }) => OndcConfig.findOneAndUpdate(
    {
      configId: CONFIG_ID,
      $or: [
        { subscriptionStatus: { $in: ["not_started", "rejected"] } },
        { subscriptionStatus: { $exists: false } }
      ]
    },
    {
      $set: {
        subscriptionStatus: "pending",
        subscriptionRequestId: requestId,
        subscriptionResponseMessage: "",
        subscriptionSubmittedAt: submittedAt
      }
    },
    { new: true }
  ).select(CONFIG_SELECT).lean(),
  encryptSecret = encryptApiKey,
  decryptSecret = decryptApiKey,
  fetchRegistry = (...args) => fetch(...args)
} = {}) {
  const router = express.Router();
  let subscriptionInFlight = false;

  router.post("/keys/generate", async (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    try {
      const config = await getConfig();
      if (!config?.subscriberId || !config.callbackUrl) {
        return res.status(409).json({ message: "Save the subscriber ID and callback URL before generating keys." });
      }
      if (["pending", "unknown", "acknowledged"].includes(config.subscriptionStatus)) {
        return res.status(409).json({ message: "Resolve the current registry request before rotating these keys." });
      }
      const signing = crypto.generateKeyPairSync("ed25519");
      const encryption = crypto.generateKeyPairSync("x25519");
      const signingPrivateKey = signing.privateKey.export({ format: "pem", type: "pkcs8" });
      const encryptionPrivateKey = encryption.privateKey.export({ format: "pem", type: "pkcs8" });
      const signingPublicKey = signing.publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
      const encryptionPublicKey = encryption.publicKey.export({ format: "der", type: "spki" }).toString("base64");
      const signingEncrypted = encryptSecret(signingPrivateKey);
      const encryptionEncrypted = encryptSecret(encryptionPrivateKey);
      const keyGeneratedAt = new Date();
      const saved = await saveConfig({
        uniqueKeyId: crypto.randomUUID(),
        signingPrivateKeyCiphertext: signingEncrypted.apiKeyCiphertext,
        signingPrivateKeyIv: signingEncrypted.apiKeyIv,
        signingPrivateKeyAuthTag: signingEncrypted.apiKeyAuthTag,
        signingPublicKey,
        encryptionPrivateKeyCiphertext: encryptionEncrypted.apiKeyCiphertext,
        encryptionPrivateKeyIv: encryptionEncrypted.apiKeyIv,
        encryptionPrivateKeyAuthTag: encryptionEncrypted.apiKeyAuthTag,
        encryptionPublicKey,
        keyGeneratedAt,
        subscriptionStatus: "not_started",
        subscriptionRequestId: "",
        subscriptionResponseMessage: "",
        subscriptionSubmittedAt: null
      });
      return res.json(shapeConfig(saved));
    } catch (error) {
      if (error.code === "API_KEY_VAULT_UNAVAILABLE") {
        return res.status(503).json({ message: "Secure key storage is unavailable. Check backend/.private permissions." });
      }
      return next(error);
    }
  });

  router.post("/subscribe", async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (subscriptionInFlight) {
      return res.status(409).json({ message: "An ONDC subscription request is already in progress." });
    }

    let config;
    try {
      config = await getConfig();
      const validation = validateSubscription(req.body, config);
      if (validation) return res.status(400).json({ message: validation });
      if (config.environment !== "preprod") {
        return res.status(400).json({ message: "This onboarding flow submits only to the ONDC pre-production registry." });
      }
      if (config.subscriptionStatus === "acknowledged") {
        return res.status(409).json({ message: "The registry already acknowledged this subscription. Check the registry record before submitting again." });
      }
      if (config.subscriptionStatus === "pending" || config.subscriptionStatus === "unknown") {
        return res.status(409).json({ message: "The previous request may still be processing. Check the ONDC registry before retrying." });
      }

      subscriptionInFlight = true;
      const result = await submitSubscription({
        config,
        profile: req.body,
        saveConfig,
        claimSubscription,
        decryptSecret,
        fetchRegistry
      });
      return res.json(result);
    } catch (error) {
      if (error.status === 409 || error.status === 502) {
        return res.status(error.status).json({ message: error.message });
      }
      return next(error);
    } finally {
      subscriptionInFlight = false;
    }
  });

  return router;
}

function validateSubscription(body, config) {
  if (!config) return "Save the ONDC subscriber settings before starting registration.";
  if (!config.keyGeneratedAt || !config.signingPublicKey || !config.encryptionPublicKey) {
    return "Generate a fresh ONDC key pair first. Keys previously shared in chat should not be reused.";
  }
  if (!config.signingPrivateKeyCiphertext || !config.encryptionPrivateKeyCiphertext) {
    return "Secure ONDC private keys are missing. Generate a fresh key pair first.";
  }
  if (typeof body?.confirmWhitelisted !== "boolean" || !body.confirmWhitelisted) {
    return "Confirm that ONDC has whitelisted this subscriber ID for pre-production before submitting.";
  }
  const callback = parseHttpsUrl(config.callbackUrl);
  if (!callback || callback.hostname.toLowerCase() !== config.subscriberId.toLowerCase()) {
    return "The callback URL must use the same host as the ONDC subscriber ID.";
  }
  const requiredText = [
    ["legalEntityName", 200],
    ["businessAddress", 500],
    ["panName", 200],
    ["authorizedSignatoryName", 200],
    ["authorizedSignatoryAddress", 500],
    ["email", 254]
  ];
  for (const [field, maxLength] of requiredText) {
    if (typeof body?.[field] !== "string" || !body[field].trim() || body[field].trim().length > maxLength) {
      return `Enter a valid ${field}.`;
    }
  }
  const pan = typeof body.panNo === "string" ? body.panNo.trim().toUpperCase() : "";
  const gst = typeof body.gstNo === "string" ? body.gstNo.trim().toUpperCase() : "";
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) return "Enter a valid 10-character PAN.";
  if (!/^[0-9A-Z]{15}$/.test(gst) || gst.slice(2, 12) !== pan) {
    return "Enter a valid GSTIN that matches the PAN.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) return "Enter a valid contact email.";
  if (!/^[0-9]{10}$/.test(String(body.mobileNo || ""))) return "Enter a 10-digit Indian contact mobile number.";
  if (!isValidIsoDate(body.incorporationDate)) return "Enter a valid date of incorporation.";
  if (typeof body.msn !== "boolean") return "Choose whether this seller app is a multi-seller network.";

  const domains = normalizeList(body.domains);
  if (!domains.length || domains.some(domain => !ALLOWED_DOMAINS.has(domain))) {
    return "Choose one or both supported logistics domains: ONDC:LOG10 and ONDC:LOG11.";
  }
  const cityCodes = normalizeList(body.cityCodes);
  if (!cityCodes.length || cityCodes.some(code => !/^(?:\*|std:[0-9]{3})$/.test(code))) {
    return "Enter ONDC city codes such as std:080, or * only if approved for registry registration.";
  }
  return "";
}

async function submitSubscription({ config, profile, saveConfig, claimSubscription, decryptSecret, fetchRegistry }) {
  const now = new Date();
  const requestId = crypto.randomUUID();
  const validUntil = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
  const callbackPath = new URL(config.callbackUrl).pathname.replace(/\/+$/, "") || "/";
  const signingPrivateKey = crypto.createPrivateKey(decryptKey(config, "signingPrivateKey", decryptSecret));
  const actualSigningPublicKey = crypto.createPublicKey(signingPrivateKey)
    .export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
  if (signingPrivateKey.asymmetricKeyType !== "ed25519" || actualSigningPublicKey !== config.signingPublicKey) {
    throw new Error("The generated ONDC signing key does not match the saved public key.");
  }
  const encryptionPrivateKey = crypto.createPrivateKey(decryptKey(config, "encryptionPrivateKey", decryptSecret));
  const actualEncryptionPublicKey = crypto.createPublicKey(encryptionPrivateKey)
    .export({ format: "der", type: "spki" }).toString("base64");
  if (encryptionPrivateKey.asymmetricKeyType !== "x25519" || actualEncryptionPublicKey !== config.encryptionPublicKey) {
    throw new Error("The generated ONDC encryption key does not match the saved public key.");
  }

  const cities = normalizeList(profile.cityCodes);
  const domains = normalizeList(profile.domains);
  const payload = {
    context: { operation: { ops_no: 2 } },
    message: {
      request_id: requestId,
      timestamp: now.toISOString(),
      entity: {
        gst: {
          legal_entity_name: profile.legalEntityName.trim(),
          business_address: profile.businessAddress.trim(),
          city_code: cities,
          gst_no: profile.gstNo.trim().toUpperCase()
        },
        pan: {
          name_as_per_pan: profile.panName.trim(),
          pan_no: profile.panNo.trim().toUpperCase(),
          date_of_incorporation: formatRegistryDate(profile.incorporationDate)
        },
        name_of_authorised_signatory: profile.authorizedSignatoryName.trim(),
        address_of_authorised_signatory: profile.authorizedSignatoryAddress.trim(),
        email_id: profile.email.trim(),
        mobile_no: Number(profile.mobileNo),
        country: "IND",
        subscriber_id: config.subscriberId,
        unique_key_id: config.uniqueKeyId,
        callback_url: callbackPath,
        key_pair: {
          signing_public_key: config.signingPublicKey,
          encryption_public_key: config.encryptionPublicKey,
          valid_from: now.toISOString(),
          valid_until: validUntil.toISOString()
        }
      },
      network_participant: domains.map(domain => ({
        subscriber_url: callbackPath,
        domain,
        type: "sellerApp",
        msn: profile.msn,
        city_code: cities
      }))
    }
  };
  const body = JSON.stringify(payload);
  const authorization = createAuthorizationHeader(body, {
    subscriberId: config.subscriberId,
    uniqueKeyId: config.uniqueKeyId,
    privateKey: signingPrivateKey,
    now: Math.floor(now.getTime() / 1000)
  });

  const claimed = await claimSubscription({ requestId, submittedAt: now });
  if (!claimed) {
    const requestError = new Error("Another registry request is pending or this subscriber is already acknowledged.");
    requestError.status = 409;
    throw requestError;
  }

  let response;
  try {
    response = await fetchRegistry(PREPROD_SUBSCRIBE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authorization,
        "X-Request-Id": crypto.randomUUID()
      },
      body,
      signal: AbortSignal.timeout(20000)
    });
  } catch (error) {
    await saveConfig({
      subscriptionStatus: "unknown",
      subscriptionResponseMessage: "No definitive registry response was received. Check registry lookup before retrying."
    });
    const requestError = new Error("The registry response could not be confirmed. Check the ONDC registry before retrying.");
    requestError.status = 502;
    throw requestError;
  }

  let registryResponse = {};
  try {
    registryResponse = await response.json();
  } catch {
    registryResponse = {};
  }
  const ack = registryResponse?.message?.ack?.status;
  const registryMessage = typeof registryResponse?.error?.message === "string"
    ? registryResponse.error.message.slice(0, 1000)
    : "";
  const acknowledged = response.ok && ack === "ACK";
  const status = acknowledged ? "acknowledged" : "rejected";
  const responseMessage = acknowledged
    ? "The pre-production registry acknowledged the subscription request."
    : registryMessage || `The registry did not acknowledge the request (HTTP ${response.status}).`;
  const saved = await saveConfig({
    subscriptionStatus: status,
    subscriptionResponseMessage: responseMessage
  });
  return {
    ...shapeConfig(saved),
    registryResult: {
      acknowledged,
      message: responseMessage
    }
  };
}

function createAuthorizationHeader(body, { subscriberId, uniqueKeyId, privateKey, now }) {
  const created = String(now);
  const expires = String(now + 3600);
  const digest = crypto.createHash("blake2b512").update(body, "utf8").digest("base64");
  const signingString = `(created): ${created}\n(expires): ${expires}\ndigest: BLAKE-512=${digest}`;
  const signature = crypto.sign(null, Buffer.from(signingString), privateKey).toString("base64");
  return `Signature keyId="${subscriberId}|${uniqueKeyId}|ed25519",algorithm="ed25519",created="${created}",expires="${expires}",headers="(created) (expires) digest",signature="${signature}"`;
}

function decryptKey(config, prefix, decryptSecret) {
  return decryptSecret({
    apiKeyCiphertext: config[`${prefix}Ciphertext`],
    apiKeyIv: config[`${prefix}Iv`],
    apiKeyAuthTag: config[`${prefix}AuthTag`]
  });
}

function normalizeList(value) {
  const values = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  return [...new Set(values.map(item => String(item).trim()).filter(Boolean))];
}

function parseHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function formatRegistryDate(value) {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

module.exports = {
  createAuthorizationHeader,
  createOndcOnboardingRouter,
  validateSubscription
};
