const crypto = require("node:crypto");
const express = require("express");
const OndcConfig = require("../models/OndcConfig");
const { decryptApiKey } = require("../utils/apiKeyVault");

const ENCRYPTION_FIELDS = [
  "+encryptionPrivateKeyCiphertext +encryptionPrivateKeyIv +encryptionPrivateKeyAuthTag",
  "+signingPrivateKeyCiphertext +signingPrivateKeyIv +signingPrivateKeyAuthTag"
].join(" ");
const REGISTRY_ENCRYPTION_PUBLIC_KEYS = {
  preprod: "MCowBQYDK2VuAyEARa/WcMCzNQp4DWjvTI4DK7vHL6EdaHqN4GjFIu9wxxM=",
  production: "MCowBQYDK2VuAyEAwASk2D4O3p/tuD8f9sNQAQlwOU2w3DAumcOK9qHCFwI="
};

function createOndcCallbacksRouter({
  getConfig = () => OndcConfig.findOne({ configId: "default" }).select(ENCRYPTION_FIELDS).lean(),
  getRegistryPublicKey = environment => REGISTRY_ENCRYPTION_PUBLIC_KEYS[environment],
  decryptPrivateKey = encryptedKey => decryptApiKey({
    apiKeyCiphertext: encryptedKey.encryptionPrivateKeyCiphertext,
    apiKeyIv: encryptedKey.encryptionPrivateKeyIv,
    apiKeyAuthTag: encryptedKey.encryptionPrivateKeyAuthTag
  }),
  decryptSigningPrivateKey = encryptedKey => decryptApiKey({
    apiKeyCiphertext: encryptedKey.signingPrivateKeyCiphertext,
    apiKeyIv: encryptedKey.signingPrivateKeyIv,
    apiKeyAuthTag: encryptedKey.signingPrivateKeyAuthTag
  })
} = {}) {
  const router = express.Router();

  router.get("/site-verification", async (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    try {
      const config = await getConfig();
      if (!config?.subscriptionRequestId || !config.signingPrivateKeyCiphertext) {
        return res.status(404).type("text/plain").send("ONDC site verification is not configured.");
      }
      const signingKey = crypto.createPrivateKey(decryptSigningPrivateKey(config));
      if (signingKey.asymmetricKeyType !== "ed25519") {
        return res.status(503).type("text/plain").send("ONDC signing key is not supported.");
      }
      const signature = crypto.sign(null, Buffer.from(config.subscriptionRequestId), signingKey).toString("base64");
      res.type("html");
      return res.send(`<!doctype html><html><head><meta name="ondc-site-verification" content="${signature}" /></head><body>ONDC Site Verification Page</body></html>`);
    } catch (error) {
      return next(error);
    }
  });

  router.post("/on_subscribe", async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const subscriberId = typeof req.body?.subscriber_id === "string" ? req.body.subscriber_id : "";
    const challenge = typeof req.body?.challenge === "string" ? req.body.challenge : "";
    if (!subscriberId || !isBase64(challenge)) {
      return res.status(400).json({ message: "A subscriber_id and base64 challenge are required." });
    }

    try {
      const config = await getConfig();
      if (!config || !config.encryptionPrivateKeyCiphertext) {
        return res.status(503).json({ message: "ONDC encryption key is not configured." });
      }
      if (subscriberId !== config.subscriberId) {
        return res.status(400).json({ message: "The subscriber_id does not match this ONDC configuration." });
      }

      const privateKey = crypto.createPrivateKey(decryptPrivateKey(config));
      const registryKeyBase64 = getRegistryPublicKey(config.environment);
      if (privateKey.asymmetricKeyType !== "x25519" || !registryKeyBase64) {
        return res.status(503).json({ message: "The ONDC encryption key or environment is not supported." });
      }
      const publicKey = crypto.createPublicKey({
        key: Buffer.from(registryKeyBase64, "base64"),
        format: "der",
        type: "spki"
      });
      const sharedKey = crypto.diffieHellman({ privateKey, publicKey });
      const encryptedChallenge = Buffer.from(challenge, "base64");
      if (!encryptedChallenge.length || encryptedChallenge.length % 16 !== 0) {
        return res.status(400).json({ message: "The ONDC challenge is invalid." });
      }

      try {
        const decipher = crypto.createDecipheriv("aes-256-ecb", sharedKey, null);
        const answer = Buffer.concat([
          decipher.update(encryptedChallenge),
          decipher.final()
        ]).toString("utf8");
        if (!answer) return res.status(400).json({ message: "The ONDC challenge is invalid." });
        return res.json({ answer });
      } catch {
        return res.status(400).json({ message: "The ONDC challenge could not be decrypted." });
      }
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

function isBase64(value) {
  return value.length > 0
    && value.length % 4 === 0
    && /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value);
}

module.exports = { createOndcCallbacksRouter };
