const assert = require("node:assert/strict");
const test = require("node:test");
const express = require("express");
const { createVerificationRouter } = require("./routes/verification");

const credentials = {
  client_id: "staging-client",
  client_secret: "staging-secret",
  accounts_module_secret: "accounts-secret",
  core_banking_module_secret: "banking-secret",
  provider_secret: "provider-secret"
};

async function startVerificationServer(t, fetchImpl, getDecentroCredentials = async () => credentials) {
  const app = express();
  app.use(express.json());
  app.use("/api/verification", (req, _res, next) => {
    req.rider = { code: "R-TEST", name: "Test Rider" };
    next();
  }, createVerificationRouter({ fetchImpl, getDecentroCredentials }));
  const server = await new Promise(resolve => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}/api/verification`;
}

test("PAN compare requires explicit consent and only returns verification match flags", async t => {
  const calls = [];
  const baseUrl = await startVerificationServer(t, async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({
      responseKey: "success_pan",
      kycResult: { idStatus: "EXISTING AND VALID", nameMatching: true, dobMatching: false }
    }));
  });

  const declined = await fetch(`${baseUrl}/pan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ panNumber: "ABCDE1234F", dateOfBirth: "1998-06-15", consent: false })
  });
  assert.equal(declined.status, 400);
  assert.equal(calls.length, 0);

  const invalidDate = await fetch(`${baseUrl}/pan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ panNumber: "ABCDE1234F", dateOfBirth: "2001-02-31", consent: true })
  });
  assert.equal(invalidDate.status, 400);
  assert.equal(calls.length, 0);

  const verified = await fetch(`${baseUrl}/pan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ panNumber: "ABCDE1234F", dateOfBirth: "1998-06-15", consent: true })
  });
  assert.deepEqual(await verified.json(), { valid: true, nameMatched: true, dateOfBirthMatched: false });
  assert.equal(calls[0].url, "https://in.staging.decentro.tech/kyc/public_registry/validate");
  assert.equal(calls[0].options.headers.client_id, credentials.client_id);
  const panPayload = JSON.parse(calls[0].options.body);
  assert.match(panPayload.reference_id, /^[a-f0-9]{32}$/);
  assert.deepEqual(panPayload, {
    reference_id: panPayload.reference_id,
    document_type: "PAN_COMPARE",
    id_number: "ABCDE1234F",
    name: "Test Rider",
    dob: "1998-06-15",
    consent: "Y",
    consent_purpose: "Rider onboarding identity verification"
  });
});

test("UPI verification uses consent and returns only the beneficiary name", async t => {
  let call;
  const baseUrl = await startVerificationServer(t, async (url, options) => {
    call = { url, options };
    return new Response(JSON.stringify({
      responseKey: "success_account_details_retrieved",
      data: { nameAsPerBank: "Test Beneficiary", accountNumber: "must-not-be-returned" }
    }));
  });

  const response = await fetch(`${baseUrl}/upi`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ upiId: "test@upi", consent: true })
  });
  assert.deepEqual(await response.json(), { valid: true, beneficiaryName: "Test Beneficiary" });
  assert.equal(call.url, "https://in.staging.decentro.tech/v2/banking/verify_pay");
  assert.equal(call.options.headers.module_secret, credentials.accounts_module_secret);
  const upiPayload = JSON.parse(call.options.body);
  assert.match(upiPayload.reference_id, /^[a-f0-9]{32}$/);
  assert.deepEqual(upiPayload, {
    reference_id: upiPayload.reference_id,
    upi_vpa: "test@upi"
  });
});

test("bank verification requests penniless validation and IFSC lookup returns bank name", async t => {
  const calls = [];
  const baseUrl = await startVerificationServer(t, async (url, options) => {
    calls.push({ url, options });
    if (url.startsWith("https://ifsc.razorpay.com/")) {
      return new Response(JSON.stringify({ BANK: "Example Bank", BRANCH: "Main Branch", ADDRESS: "private extra data" }));
    }
    return new Response(JSON.stringify({
      accountStatus: "valid",
      beneficiaryName: "Test Account Holder",
      validationType: "penniless"
    }));
  });

  const bankResponse = await fetch(`${baseUrl}/bank-account`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ accountNumber: "123456789012", ifsc: "ABCD0123456", consent: true })
  });
  assert.deepEqual(await bankResponse.json(), {
    valid: true,
    beneficiaryName: "Test Account Holder",
    validationType: "penniless"
  });
  assert.equal(calls[0].url, "https://in.staging.decentro.tech/core_banking/money_transfer/validate_account");
  assert.equal(calls[0].options.headers.module_secret, credentials.core_banking_module_secret);
  assert.equal(calls[0].options.headers.provider_secret, credentials.provider_secret);
  assert.equal(JSON.parse(calls[0].options.body).validation_type, "penniless");

  const ifscResponse = await fetch(`${baseUrl}/ifsc/abcd0123456`);
  assert.deepEqual(await ifscResponse.json(), { bankName: "Example Bank", branch: "Main Branch" });
});

test("verification reports missing credentials without calling providers", async t => {
  let providerCalled = false;
  const baseUrl = await startVerificationServer(t, async () => {
    providerCalled = true;
    return new Response("{}");
  }, async () => null);

  const response = await fetch(`${baseUrl}/upi`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ upiId: "test@upi", consent: true })
  });
  assert.equal(response.status, 503);
  assert.match((await response.json()).message, /Decentro credentials are not configured/);
  assert.equal(providerCalled, false);
});
