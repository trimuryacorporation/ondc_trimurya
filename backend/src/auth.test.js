const assert = require("node:assert/strict");
const test = require("node:test");
const express = require("express");
const { createAdminAuth, createRiderAuth } = require("./auth");
const { createApiIntegrationsRouter } = require("./routes/apiIntegrations");
const { createOndcConfigRouter } = require("./routes/ondcConfig");
const { decryptApiKey } = require("./utils/apiKeyVault");
const { hashPassword } = require("./utils/passwordHash");

const testAdmin = { userId: "admin", passwordHash: hashPassword("a-strong-password-2026") };

async function startTestServer({ findAdminByUserId = async userId => userId === testAdmin.userId ? testAdmin : null } = {}) {
  const app = express();
  app.use(express.json());
  const { router, requireAdmin } = createAdminAuth({ findAdminByUserId });
  const integrations = [];
  app.use("/api/auth", router);
  app.get("/api/private", requireAdmin, (req, res) => res.json({ userId: req.admin.userId }));
  app.use("/api/integrations", requireAdmin, createApiIntegrationsRouter({
    listIntegrations: async () => integrations,
    createIntegration: async values => {
      const integration = { ...values, id: `test-${integrations.length + 1}`, createdAt: new Date().toISOString() };
      integrations.unshift(integration);
      return integration;
    },
    updateIntegrationKey: async (id, encryptedKey) => {
      const integration = integrations.find(item => item.id === id);
      if (!integration) return null;
      Object.assign(integration, encryptedKey, { apiKeyConfigured: true });
      return integration;
    }
  }));
  app.use("/api/ondc", requireAdmin, createOndcConfigRouter({ getConfig: async () => null }));
  const server = await new Promise(resolve => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}/api`, integrations };
}

test("admin login, protected route, and logout use a revocable session", async t => {
  const { server, baseUrl, integrations } = await startTestServer();
  t.after(() => server.close());

  const unauthorized = await fetch(`${baseUrl}/private`);
  assert.equal(unauthorized.status, 401);

  const rejected = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: "admin", password: "wrong-password" })
  });
  assert.equal(rejected.status, 401);

  const login = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: "admin", password: "a-strong-password-2026" })
  });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get("set-cookie");
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/);
  const cookie = setCookie.split(";")[0];

  const privateResponse = await fetch(`${baseUrl}/private`, { headers: { Cookie: cookie } });
  assert.deepEqual(await privateResponse.json(), { userId: "admin" });
  const ondcConfigResponse = await fetch(`${baseUrl}/ondc/config`, { headers: { Cookie: cookie } });
  assert.equal(ondcConfigResponse.status, 200);
  assert.equal((await ondcConfigResponse.json()).configured, false);

  const protectedIntegrations = await fetch(`${baseUrl}/integrations`);
  assert.equal(protectedIntegrations.status, 401);
  const protectedOndcConfig = await fetch(`${baseUrl}/ondc/config`);
  assert.equal(protectedOndcConfig.status, 401);

  const rejectedHttpUrl = await fetch(`${baseUrl}/integrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: "Example API", category: "other", baseUrl: "http://example.com" })
  });
  assert.equal(rejectedHttpUrl.status, 400);

  const rejectedCredential = await fetch(`${baseUrl}/integrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: "Example API", category: "other", baseUrl: "https://example.com", token: "not-a-real-secret" })
  });
  assert.equal(rejectedCredential.status, 400);

  const createdIntegration = await fetch(`${baseUrl}/integrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: "Example API", category: "other", baseUrl: "https://example.com/v1", docsUrl: "https://example.com/docs" })
  });
  assert.equal(createdIntegration.status, 201);
  const createdBody = await createdIntegration.json();
  assert.deepEqual({ ...createdBody, createdAt: undefined }, {
    id: "test-1",
    name: "Example API",
    category: "other",
    baseUrl: "https://example.com/v1",
    docsUrl: "https://example.com/docs",
    description: "",
    apiKeyConfigured: false,
    createdAt: undefined
  });
  assert.ok(createdBody.createdAt);
  const integrationList = await fetch(`${baseUrl}/integrations`, { headers: { Cookie: cookie } });
  assert.equal((await integrationList.json()).length, 1);

  const mapsIntegration = await fetch(`${baseUrl}/integrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      name: "Maps API",
      category: "maps",
      baseUrl: "https://maps.googleapis.com/maps/api",
      apiKey: "initial-test-key"
    })
  });
  assert.equal(mapsIntegration.status, 201);
  const mapsBody = await mapsIntegration.json();
  assert.equal(mapsBody.category, "maps");
  assert.equal(mapsBody.apiKeyConfigured, true);
  assert.equal(JSON.stringify(mapsBody).includes("initial-test-key"), false);

  const keyValue = "test-google-maps-key-not-returned";
  const savedKey = await fetch(`${baseUrl}/integrations/test-2/api-key`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ apiKey: keyValue })
  });
  assert.equal(savedKey.status, 200);
  const savedKeyBody = await savedKey.json();
  assert.equal(savedKeyBody.apiKeyConfigured, true);
  assert.equal(JSON.stringify(savedKeyBody).includes(keyValue), false);
  const storedIntegration = integrations.find(item => item.id === "test-2");
  assert.notEqual(storedIntegration.apiKeyCiphertext, keyValue);
  assert.equal(decryptApiKey(storedIntegration), keyValue);

  const localVaultSave = await fetch(`${baseUrl}/integrations/test-2/api-key`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ apiKey: "another-test-key" })
  });
  assert.equal(localVaultSave.status, 200);
  assert.equal(decryptApiKey(storedIntegration), "another-test-key");

  const savedIntegrations = await (await fetch(`${baseUrl}/integrations`, { headers: { Cookie: cookie } })).json();
  const listedMapsIntegration = savedIntegrations.find(item => item.id === "test-2");
  assert.equal(listedMapsIntegration.apiKeyConfigured, true);
  assert.equal("apiKeyCiphertext" in listedMapsIntegration, false);

  const logout = await fetch(`${baseUrl}/auth/logout`, { method: "POST", headers: { Cookie: cookie } });
  assert.equal(logout.status, 204);
  const expiredSession = await fetch(`${baseUrl}/auth/session`, { headers: { Cookie: cookie } });
  assert.equal(expiredSession.status, 401);
});

test("admin login is rejected when MongoDB has no matching admin account", async t => {
  const { server, baseUrl } = await startTestServer({ findAdminByUserId: async () => null });
  t.after(() => server.close());

  const response = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: "admin", password: "any-password" })
  });
  assert.equal(response.status, 401);
});

test("rider login accepts a phone ID and returns only its linked rider profile", async t => {
  let savedProfile = { panNumber: "", paymentMethod: "upi", upiId: "", bankAccountNumber: "", bankIfsc: "" };

  const app = express();
  app.use(express.json());
  app.use("/api/auth/rider", createRiderAuth({
    findRiderCredentialByPhone: async phone => phone === "9876543210"
      ? { riderCode: "R-TEST", passwordHash: hashPassword("rider-test-password") }
      : null,
    findRiderByCode: async code => code === "R-TEST"
      ? { phone: "+91 98765 43210", code: "R-TEST", name: "Test Rider", area: "Test area" }
      : null,
    findRiderProfileByCode: async code => code === "R-TEST" ? { ...savedProfile } : null,
    updateRiderProfileByCode: async (code, updates) => {
      if (code !== "R-TEST") return null;
      savedProfile = { ...savedProfile, ...updates };
      return { ...savedProfile };
    }
  }).router);
  const server = await new Promise(resolve => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/auth/rider`;
  t.after(() => server.close());

  const login = await fetch(`${baseUrl}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: "9876543210", password: "rider-test-password" })
  });
  assert.equal(login.status, 200);
  assert.match(login.headers.get("set-cookie"), /trimurya_rider_session=.*HttpOnly/);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  assert.deepEqual((await (await fetch(`${baseUrl}/session`, { headers: { Cookie: cookie } })).json()).user, {
    id: "+91 98765 43210",
    riderCode: "R-TEST",
    name: "Test Rider",
    area: "Test area"
  });

  const protectedProfile = await fetch(`${baseUrl}/profile`);
  assert.equal(protectedProfile.status, 401);

  const initialProfile = await fetch(`${baseUrl}/profile`, { headers: { Cookie: cookie } });
  assert.deepEqual(await initialProfile.json(), savedProfile);

  const invalidPan = await fetch(`${baseUrl}/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ panNumber: "not-a-pan" })
  });
  assert.equal(invalidPan.status, 400);

  const invalidBankAccount = await fetch(`${baseUrl}/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ paymentMethod: "bank", bankAccountNumber: "not-a-number" })
  });
  assert.equal(invalidBankAccount.status, 400);

  const invalidIfsc = await fetch(`${baseUrl}/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ bankIfsc: "bad-ifsc" })
  });
  assert.equal(invalidIfsc.status, 400);

  const invalidField = await fetch(`${baseUrl}/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ riderCode: "R-OTHER", panName: "Other Rider" })
  });
  assert.equal(invalidField.status, 400);

  const profileUpdate = await fetch(`${baseUrl}/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      panNumber: "abcde1234f",
      paymentMethod: "upi",
      upiId: "test@upi"
    })
  });
  assert.equal(profileUpdate.status, 200);
  assert.deepEqual(await profileUpdate.json(), {
    panNumber: "ABCDE1234F",
    paymentMethod: "upi",
    upiId: "test@upi",
    bankAccountNumber: "",
    bankIfsc: ""
  });

  const bankProfileUpdate = await fetch(`${baseUrl}/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      paymentMethod: "bank",
      bankAccountNumber: "123456789012",
      bankIfsc: "abcd0123456"
    })
  });
  assert.equal(bankProfileUpdate.status, 200);
  assert.deepEqual(await bankProfileUpdate.json(), {
    panNumber: "ABCDE1234F",
    paymentMethod: "bank",
    upiId: "",
    bankAccountNumber: "123456789012",
    bankIfsc: "ABCD0123456"
  });

  const persistedProfile = await fetch(`${baseUrl}/profile`, { headers: { Cookie: cookie } });
  assert.deepEqual(await persistedProfile.json(), savedProfile);

  const logout = await fetch(`${baseUrl}/logout`, { method: "POST", headers: { Cookie: cookie } });
  assert.equal(logout.status, 204);
  const expiredSession = await fetch(`${baseUrl}/session`, { headers: { Cookie: cookie } });
  assert.equal(expiredSession.status, 401);
});
