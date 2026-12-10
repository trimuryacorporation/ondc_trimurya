const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const test = require("node:test");
const express = require("express");
const { createOndcConfigRouter } = require("./routes/ondcConfig");

const signingPrivateKey = crypto.generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" });
const encryptionPrivateKey = crypto.generateKeyPairSync("x25519").privateKey.export({ type: "pkcs8", format: "pem" });
const signingKeyPair = crypto.generateKeyPairSync("ed25519");
const signingSeed = signingKeyPair.privateKey.export({ type: "pkcs8", format: "der" }).subarray(-32);
const signingPublic = signingKeyPair.publicKey.export({ type: "spki", format: "der" }).subarray(-32);
const ondcSigningPrivateKey = Buffer.concat([signingSeed, signingPublic]).toString("base64");
const ondcEncryptionPrivateKey = crypto.generateKeyPairSync("x25519")
  .privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");

async function startConfigServer(t) {
  let storedConfig = null;
  const app = express();
  app.use(express.json());
  app.use("/api/ondc", createOndcConfigRouter({
    getConfig: async () => storedConfig,
    saveConfig: async values => {
      storedConfig = { ...(storedConfig || {}), ...values };
      return storedConfig;
    }
  }));
  const server = await new Promise(resolve => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}/api/ondc`;
}

test("ONDC config stores private keys encrypted and never returns them", async t => {
  const baseUrl = await startConfigServer(t);
  const saved = await fetch(`${baseUrl}/config`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      environment: "preprod",
      subscriberId: "logistics.example.com",
      uniqueKeyId: "trimurya-key-1",
      gatewayUrl: "https://gateway.example.com",
      callbackUrl: "https://logistics.example.com/ondc",
      signingPrivateKey,
      encryptionPrivateKey
    })
  });
  assert.equal(saved.status, 200);
  const response = await saved.json();
  assert.equal(response.signingPrivateKeyConfigured, true);
  assert.equal(response.encryptionPrivateKeyConfigured, true);
  assert.equal(JSON.stringify(response).includes(signingPrivateKey), false);
  assert.equal(JSON.stringify(response).includes(encryptionPrivateKey), false);

  const loaded = await fetch(`${baseUrl}/config`);
  assert.equal(loaded.headers.get("cache-control"), "no-store");
  assert.deepEqual(await loaded.json(), response);
});

test("ONDC config accepts ONDC base64 Ed25519 and X25519 private keys", async t => {
  const baseUrl = await startConfigServer(t);
  const saved = await fetch(`${baseUrl}/config`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      environment: "preprod",
      subscriberId: "logistics.example.com",
      uniqueKeyId: "trimurya-key-1",
      gatewayUrl: "https://gateway.example.com",
      callbackUrl: "https://logistics.example.com/ondc",
      signingPrivateKey: ondcSigningPrivateKey,
      encryptionPrivateKey: ondcEncryptionPrivateKey
    })
  });
  assert.equal(saved.status, 200);
  const response = await saved.json();
  assert.equal(response.signingPrivateKeyConfigured, true);
  assert.equal(response.encryptionPrivateKeyConfigured, true);
  assert.equal(JSON.stringify(response).includes(ondcSigningPrivateKey), false);
  assert.equal(JSON.stringify(response).includes(ondcEncryptionPrivateKey), false);
});

test("ONDC config rejects insecure endpoints and unknown fields", async t => {
  const baseUrl = await startConfigServer(t);
  const invalidUrl = await fetch(`${baseUrl}/config`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      environment: "preprod",
      subscriberId: "logistics.example.com",
      uniqueKeyId: "key-1",
      gatewayUrl: "http://gateway.example.com",
      callbackUrl: "https://logistics.example.com/ondc"
    })
  });
  assert.equal(invalidUrl.status, 400);

  const unknownField = await fetch(`${baseUrl}/config`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      environment: "preprod",
      subscriberId: "logistics.example.com",
      uniqueKeyId: "key-1",
      gatewayUrl: "https://gateway.example.com",
      callbackUrl: "https://logistics.example.com/ondc",
      adminPassword: "must-not-be-accepted"
    })
  });
  assert.equal(unknownField.status, 400);
});

test("ONDC config rejects malformed private keys", async t => {
  const baseUrl = await startConfigServer(t);
  const response = await fetch(`${baseUrl}/config`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      environment: "preprod",
      subscriberId: "logistics.example.com",
      uniqueKeyId: "key-1",
      gatewayUrl: "https://gateway.example.com",
      callbackUrl: "https://logistics.example.com/ondc",
      signingPrivateKey: "-----BEGIN PRIVATE KEY-----\nnot-a-real-key\n-----END PRIVATE KEY-----"
    })
  });
  assert.equal(response.status, 400);
});

test("ONDC config rejects ONDC signing keys with mismatched public key bytes", async t => {
  const baseUrl = await startConfigServer(t);
  const invalidSigningKey = Buffer.concat([signingSeed, Buffer.alloc(32)]).toString("base64");
  const response = await fetch(`${baseUrl}/config`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      environment: "preprod",
      subscriberId: "logistics.example.com",
      uniqueKeyId: "key-1",
      gatewayUrl: "https://gateway.example.com",
      callbackUrl: "https://logistics.example.com/ondc",
      signingPrivateKey: invalidSigningKey
    })
  });
  assert.equal(response.status, 400);
});

test("ONDC config allows metadata updates without replacing saved private keys", async t => {
  const baseUrl = await startConfigServer(t);
  const initialConfig = {
    environment: "preprod",
    subscriberId: "logistics.example.com",
    uniqueKeyId: "key-1",
    gatewayUrl: "https://gateway.example.com",
    callbackUrl: "https://logistics.example.com/ondc",
    signingPrivateKey,
    encryptionPrivateKey
  };
  await fetch(`${baseUrl}/config`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(initialConfig)
  });
  const updated = await fetch(`${baseUrl}/config`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...initialConfig, gatewayUrl: "https://new-gateway.example.com" })
  });
  const response = await updated.json();
  assert.equal(response.gatewayUrl, "https://new-gateway.example.com");
  assert.equal(response.signingPrivateKeyConfigured, true);
  assert.equal(response.encryptionPrivateKeyConfigured, true);
});
