const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const test = require("node:test");
const express = require("express");
const { createOndcOnboardingRouter } = require("./routes/ondcOnboarding");
const { decryptApiKey, encryptApiKey } = require("./utils/apiKeyVault");

const profile = {
  legalEntityName: "Trimurya Corporation",
  businessAddress: "Mumbai, Maharashtra",
  gstNo: "27ABCDE1234F1Z5",
  panName: "Trimurya Corporation",
  panNo: "ABCDE1234F",
  incorporationDate: "2020-06-15",
  authorizedSignatoryName: "Authorized Person",
  authorizedSignatoryAddress: "Mumbai, Maharashtra",
  email: "ops@example.com",
  mobileNo: "9876543210",
  domains: ["ONDC:LOG10", "ONDC:LOG11"],
  cityCodes: ["*"],
  msn: false,
  confirmWhitelisted: true
};

async function startOnboardingServer(t, { registryResponse = { message: { ack: { status: "ACK" } } } } = {}) {
  let storedConfig = {
    configId: "default",
    configured: true,
    environment: "preprod",
    subscriberId: "api.example.com",
    uniqueKeyId: "old-key",
    gatewayUrl: "https://preprod.gateway.ondc.org",
    callbackUrl: "https://api.example.com/ondc"
  };
  const vaultKey = crypto.randomBytes(32);
  let registryCalls = 0;
  let lastRegistryRequest = null;
  const app = express();
  app.use(express.json());
  const dependencies = {
    getConfig: async () => storedConfig,
    saveConfig: async values => {
      storedConfig = { ...storedConfig, ...values };
      return storedConfig;
    },
    claimSubscription: async ({ requestId, submittedAt }) => {
      if (["pending", "unknown", "acknowledged"].includes(storedConfig.subscriptionStatus)) return null;
      storedConfig = {
        ...storedConfig,
        subscriptionStatus: "pending",
        subscriptionRequestId: requestId,
        subscriptionResponseMessage: "",
        subscriptionSubmittedAt: submittedAt
      };
      return storedConfig;
    },
    encryptSecret: value => encryptApiKey(value, vaultKey),
    decryptSecret: value => decryptApiKey(value, vaultKey),
    fetchRegistry: async (url, options) => {
      registryCalls += 1;
      assert.equal(url, "https://preprod.registry.ondc.org/ondc/subscribe");
      lastRegistryRequest = { url, options };
      return {
        ok: true,
        status: 200,
        json: async () => registryResponse,
        options
      };
    }
  };
  app.use("/api/ondc", createOndcOnboardingRouter(dependencies));
  const server = await new Promise(resolve => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  t.after(() => server.close());
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}/api/ondc`,
    getConfig: () => storedConfig,
    registryCalls: () => registryCalls,
    lastRegistryRequest: () => lastRegistryRequest
  };
}

test("ONDC onboarding generates fresh private keys without returning them", async t => {
  const server = await startOnboardingServer(t);
  const response = await fetch(`${server.baseUrl}/keys/generate`, { method: "POST" });
  assert.equal(response.status, 200);
  const config = await response.json();

  assert.equal(config.signingPrivateKeyConfigured, true);
  assert.equal(config.encryptionPrivateKeyConfigured, true);
  assert.equal(config.keyGeneratedAt !== null, true);
  assert.equal(Buffer.from(config.signingPublicKey, "base64").length, 32);
  assert.match(config.encryptionPublicKey, /^MCowBQYDK2VuAy/);
  assert.equal(JSON.stringify(config).includes("PRIVATE KEY"), false);
  assert.equal(server.getConfig().subscriptionStatus, "not_started");
});

test("ONDC subscription sends a signed pre-production seller-app request and records ACK", async t => {
  const server = await startOnboardingServer(t);
  await fetch(`${server.baseUrl}/keys/generate`, { method: "POST" });

  const response = await fetch(`${server.baseUrl}/subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile)
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.subscriptionStatus, "acknowledged");
  assert.equal(result.registryResult.acknowledged, true);
  assert.equal(server.registryCalls(), 1);

  const requestId = server.getConfig().subscriptionRequestId;
  assert.match(requestId, /^[0-9a-f-]{36}$/i);
  assert.equal(server.getConfig().subscriptionResponseMessage, result.registryResult.message);
  const { options } = server.lastRegistryRequest();
  const payload = JSON.parse(options.body);
  assert.equal(payload.context.operation.ops_no, 2);
  assert.equal(payload.message.entity.callback_url, "/ondc");
  assert.deepEqual(payload.message.network_participant.map(participant => participant.domain), profile.domains);
  assert.equal(payload.message.entity.pan.date_of_incorporation, "15/06/2020");
  const authHeader = options.headers.Authorization;
  const signature = authHeader.match(/signature="([^"]+)"/)[1];
  const created = authHeader.match(/created="([^"]+)"/)[1];
  const expires = authHeader.match(/expires="([^"]+)"/)[1];
  const digest = crypto.createHash("blake2b512").update(options.body).digest("base64");
  const signingString = `(created): ${created}\n(expires): ${expires}\ndigest: BLAKE-512=${digest}`;
  const signingPublicKey = crypto.createPublicKey({
    key: Buffer.concat([
      Buffer.from("302a300506032b6570032100", "hex"),
      Buffer.from(server.getConfig().signingPublicKey, "base64")
    ]),
    format: "der",
    type: "spki"
  });
  assert.equal(crypto.verify(null, Buffer.from(signingString), signingPublicKey, Buffer.from(signature, "base64")), true);
  for (const field of ["legalEntityName", "businessAddress", "gstNo", "panNo", "email"]) {
    assert.equal(Object.prototype.hasOwnProperty.call(server.getConfig(), field), false);
  }

  const duplicate = await fetch(`${server.baseUrl}/subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile)
  });
  assert.equal(duplicate.status, 409);
  assert.equal(server.registryCalls(), 1);
});

test("ONDC subscription requires an explicit whitelist confirmation before sending", async t => {
  const server = await startOnboardingServer(t);
  await fetch(`${server.baseUrl}/keys/generate`, { method: "POST" });

  const response = await fetch(`${server.baseUrl}/subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...profile, confirmWhitelisted: false })
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /whitelisted/i);
  assert.equal(server.registryCalls(), 0);
});
