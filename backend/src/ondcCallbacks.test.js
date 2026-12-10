const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const test = require("node:test");
const express = require("express");
const { createOndcCallbacksRouter } = require("./routes/ondcCallbacks");

async function startCallbackServer(t, overrides = {}) {
  const app = express();
  app.use(express.json());
  app.use("/ondc", createOndcCallbacksRouter({
    getConfig: async () => ({
      subscriberId: "api.example.com",
      environment: "preprod",
      encryptionPrivateKeyCiphertext: "encrypted-test-key"
    }),
    ...overrides
  }));
  const server = await new Promise(resolve => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}/ondc`;
}

test("ONDC on_subscribe decrypts the registry challenge and returns its answer", async t => {
  const participant = crypto.generateKeyPairSync("x25519");
  const registry = crypto.generateKeyPairSync("x25519");
  const sharedKey = crypto.diffieHellman({
    privateKey: registry.privateKey,
    publicKey: participant.publicKey
  });
  const cipher = crypto.createCipheriv("aes-256-ecb", sharedKey, null);
  const encryptedChallenge = Buffer.concat([
    cipher.update("ondc-preprod-challenge", "utf8"),
    cipher.final()
  ]).toString("base64");
  const registryPublicKey = registry.publicKey.export({ format: "der", type: "spki" }).toString("base64");
  const participantPrivateKey = participant.privateKey.export({ format: "pem", type: "pkcs8" });
  const baseUrl = await startCallbackServer(t, {
    decryptPrivateKey: () => participantPrivateKey,
    getRegistryPublicKey: () => registryPublicKey
  });

  const response = await fetch(`${baseUrl}/on_subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subscriber_id: "api.example.com", challenge: encryptedChallenge })
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { answer: "ondc-preprod-challenge" });
});

test("ONDC on_subscribe rejects a different subscriber ID and malformed challenges", async t => {
  const baseUrl = await startCallbackServer(t, {
    decryptPrivateKey: () => {
      throw new Error("The key must not be loaded for invalid requests.");
    }
  });

  const wrongSubscriber = await fetch(`${baseUrl}/on_subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subscriber_id: "other.example.com", challenge: "YWJjZA==" })
  });
  assert.equal(wrongSubscriber.status, 400);

  const malformedChallenge = await fetch(`${baseUrl}/on_subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subscriber_id: "api.example.com", challenge: "not-base64" })
  });
  assert.equal(malformedChallenge.status, 400);
});

test("ONDC site-verification route signs the saved registration request ID", async t => {
  const signing = crypto.generateKeyPairSync("ed25519");
  const requestId = "ondc-registration-test-request";
  const privateKey = signing.privateKey.export({ format: "pem", type: "pkcs8" });
  const app = express();
  app.use("/ondc", createOndcCallbacksRouter({
    getConfig: async () => ({
      subscriptionRequestId: requestId,
      signingPrivateKeyCiphertext: "encrypted-test-key"
    }),
    decryptSigningPrivateKey: () => privateKey
  }));
  const server = await new Promise(resolve => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  t.after(() => server.close());

  const response = await fetch(`http://127.0.0.1:${server.address().port}/ondc/site-verification`);
  const html = await response.text();
  const signature = html.match(/name="ondc-site-verification" content="([^"]+)"/)?.[1];
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.ok(signature);
  assert.equal(crypto.verify(null, Buffer.from(requestId), signing.publicKey, Buffer.from(signature, "base64")), true);
});
