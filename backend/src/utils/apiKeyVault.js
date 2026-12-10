const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const vaultDirectory = path.join(__dirname, "..", "..", ".private");
const vaultKeyPath = path.join(vaultDirectory, "api-vault.key");

function getEncryptionKey() {
  return getOrCreateLocalKey();
}

function getLegacyEncryptionKey() {
  const configuredKey = process.env.API_KEY_ENCRYPTION_KEY;
  if (typeof configuredKey === "string" && configuredKey.trim()) {
    const key = Buffer.from(configuredKey.trim(), "base64");
    if (key.length === 32 && key.toString("base64") === configuredKey.trim()) return key;
    const error = new Error("API_KEY_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
    error.code = "API_KEY_VAULT_UNAVAILABLE";
    throw error;
  }
  const error = new Error("No legacy API_KEY_ENCRYPTION_KEY is configured for migration.");
  error.code = "API_KEY_VAULT_UNAVAILABLE";
  throw error;
}

function getOrCreateLocalKey() {
  try {
    return readLocalKey();
  } catch (error) {
    if (error.code !== "ENOENT") throw vaultUnavailable(error);
  }

  try {
    fs.mkdirSync(vaultDirectory, { recursive: true, mode: 0o700 });
    const key = crypto.randomBytes(32);
    fs.writeFileSync(vaultKeyPath, key, { flag: "wx", mode: 0o600 });
    return key;
  } catch (error) {
    if (error.code === "EEXIST") {
      try {
        return readLocalKey();
      } catch (readError) {
        throw vaultUnavailable(readError);
      }
    }
    throw vaultUnavailable(error);
  }
}

function readLocalKey() {
  const key = fs.readFileSync(vaultKeyPath);
  if (key.length !== 32) {
    const error = new Error("The local API key vault file must contain exactly 32 bytes.");
    error.code = "API_KEY_VAULT_UNAVAILABLE";
    throw error;
  }
  return key;
}

function vaultUnavailable(cause) {
  const error = new Error("The local API key vault is unavailable. Check permissions for backend/.private.");
  error.code = "API_KEY_VAULT_UNAVAILABLE";
  error.cause = cause;
  return error;
}

function encryptApiKey(apiKey, encryptionKey = getEncryptionKey()) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey, iv);
  const ciphertext = Buffer.concat([cipher.update(apiKey, "utf8"), cipher.final()]);
  return {
    apiKeyCiphertext: ciphertext.toString("base64"),
    apiKeyIv: iv.toString("base64"),
    apiKeyAuthTag: cipher.getAuthTag().toString("base64")
  };
}

function decryptApiKey(encryptedApiKey, encryptionKey = getEncryptionKey()) {
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    encryptionKey,
    Buffer.from(encryptedApiKey.apiKeyIv, "base64")
  );
  decipher.setAuthTag(Buffer.from(encryptedApiKey.apiKeyAuthTag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedApiKey.apiKeyCiphertext, "base64")),
    decipher.final()
  ]).toString("utf8");
}

module.exports = {
  decryptApiKey,
  encryptApiKey,
  getEncryptionKey,
  getLegacyEncryptionKey,
  getLocalEncryptionKey: getOrCreateLocalKey
};
