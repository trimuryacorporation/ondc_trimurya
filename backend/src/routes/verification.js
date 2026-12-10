const crypto = require("node:crypto");
const express = require("express");
const ApiIntegration = require("../models/ApiIntegration");
const { decryptApiKey } = require("../utils/apiKeyVault");

const DECENTRO_INTEGRATION_NAME = "Decentro Identity Verification";
const decentroHosts = {
  staging: "https://in.staging.decentro.tech",
  production: "https://in.decentro.tech"
};

function createVerificationRouter({
  getDecentroCredentials = readDecentroCredentials,
  fetchImpl = (...args) => fetch(...args)
} = {}) {
  const router = express.Router();

  router.post("/pan", async (req, res, next) => {
    const panNumber = typeof req.body?.panNumber === "string" ? req.body.panNumber.trim().toUpperCase() : "";
    const dateOfBirth = typeof req.body?.dateOfBirth === "string" ? req.body.dateOfBirth.trim() : "";
    if (req.body?.consent !== true) return res.status(400).json({ message: "Consent is required before PAN verification." });
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panNumber)) return res.status(400).json({ message: "Enter a valid PAN number." });
    if (!isPastDate(dateOfBirth)) return res.status(400).json({ message: "Enter a valid date of birth in the past." });
    const riderName = typeof req.rider?.name === "string" ? req.rider.name.trim() : "";
    if (riderName.length < 2 || /^\+?[\d\s()-]+$/.test(riderName)) {
      return res.status(400).json({ message: "Your rider profile must have a valid name before PAN verification." });
    }

    try {
      const credentials = await credentialsFor(res, getDecentroCredentials, ["client_id", "client_secret"]);
      if (!credentials) return;
      const response = await callDecentro(fetchImpl, credentials, "/kyc/public_registry/validate", {
        reference_id: crypto.randomBytes(16).toString("hex"),
        document_type: "PAN_COMPARE",
        id_number: panNumber,
        name: riderName,
        dob: dateOfBirth,
        consent: "Y",
        consent_purpose: "Rider onboarding identity verification"
      }, ["client_id", "client_secret"]);
      const result = response?.kycResult || {};
      return res.json({
        valid: response?.responseKey === "success_pan" && result.idStatus === "EXISTING AND VALID",
        nameMatched: result.nameMatching === true,
        dateOfBirthMatched: result.dobMatching === true
      });
    } catch (error) {
      return handleVerificationError(error, res, next);
    }
  });

  router.post("/upi", async (req, res, next) => {
    const upiId = typeof req.body?.upiId === "string" ? req.body.upiId.trim() : "";
    if (req.body?.consent !== true) return res.status(400).json({ message: "Consent is required before UPI verification." });
    if (!/^[^\s@]+@[^\s@]+$/.test(upiId)) return res.status(400).json({ message: "Enter a valid UPI ID." });

    try {
      const credentials = await credentialsFor(res, getDecentroCredentials, ["client_id", "client_secret", "accounts_module_secret"]);
      if (!credentials) return;
      const response = await callDecentro(fetchImpl, credentials, "/v2/banking/verify_pay", {
        reference_id: crypto.randomBytes(16).toString("hex"),
        upi_vpa: upiId
      }, ["client_id", "client_secret", "accounts_module_secret"]);
      const valid = response?.responseKey === "success_account_details_retrieved";
      return res.json({
        valid,
        beneficiaryName: valid && typeof response?.data?.nameAsPerBank === "string" ? response.data.nameAsPerBank : ""
      });
    } catch (error) {
      return handleVerificationError(error, res, next);
    }
  });

  router.post("/bank-account", async (req, res, next) => {
    const accountNumber = typeof req.body?.accountNumber === "string" ? req.body.accountNumber.trim() : "";
    const ifsc = typeof req.body?.ifsc === "string" ? req.body.ifsc.trim().toUpperCase() : "";
    if (req.body?.consent !== true) return res.status(400).json({ message: "Consent is required before bank account verification." });
    if (!/^[0-9]{6,18}$/.test(accountNumber)) return res.status(400).json({ message: "Enter a bank account number with 6 to 18 digits." });
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return res.status(400).json({ message: "Enter a valid IFSC code." });

    try {
      const credentials = await credentialsFor(res, getDecentroCredentials, [
        "client_id", "client_secret", "core_banking_module_secret", "provider_secret"
      ]);
      if (!credentials) return;
      const response = await callDecentro(fetchImpl, credentials, "/core_banking/money_transfer/validate_account", {
        reference_id: crypto.randomBytes(16).toString("hex"),
        purpose_message: "RiderPayoutAccountVerification",
        validation_type: "penniless",
        beneficiary_details: { account_number: accountNumber, ifsc }
      }, ["client_id", "client_secret", "core_banking_module_secret", "provider_secret"]);
      const valid = String(response?.accountStatus || "").toLowerCase() === "valid";
      return res.json({
        valid,
        beneficiaryName: valid && typeof response?.beneficiaryName === "string" ? response.beneficiaryName : "",
        validationType: typeof response?.validationType === "string" ? response.validationType : "penniless"
      });
    } catch (error) {
      return handleVerificationError(error, res, next);
    }
  });

  router.get("/ifsc/:ifsc", async (req, res) => {
    const ifsc = typeof req.params.ifsc === "string" ? req.params.ifsc.trim().toUpperCase() : "";
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return res.status(400).json({ message: "Enter a valid IFSC code." });

    try {
      const response = await fetchImpl(`https://ifsc.razorpay.com/${ifsc}`, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10000)
      });
      if (response.status === 404) return res.status(404).json({ message: "No bank was found for this IFSC code." });
      if (!response.ok) return res.status(502).json({ message: "Bank-name lookup is temporarily unavailable." });
      const result = await response.json();
      if (!result || typeof result.BANK !== "string" || !result.BANK.trim()) {
        return res.status(502).json({ message: "Bank-name lookup returned an invalid response." });
      }
      return res.json({
        bankName: result.BANK.trim(),
        branch: typeof result.BRANCH === "string" ? result.BRANCH.trim() : ""
      });
    } catch (error) {
      if (error instanceof VerificationProviderError) return res.status(error.status).json({ message: error.message });
      return res.status(502).json({ message: "Bank-name lookup is temporarily unavailable." });
    }
  });

  return router;
}

async function readDecentroCredentials() {
  const integration = await ApiIntegration.findOne({
    name: DECENTRO_INTEGRATION_NAME,
    apiKeyConfigured: true
  }).select("+apiKeyCiphertext +apiKeyIv +apiKeyAuthTag").lean();
  if (!integration) return null;

  try {
    const credentials = JSON.parse(decryptApiKey(integration));
    if (!credentials || typeof credentials !== "object" || Array.isArray(credentials)) {
      throw new Error("Credentials must be a JSON object.");
    }
    return credentials;
  } catch (error) {
    if (error.code === "API_KEY_VAULT_UNAVAILABLE") throw error;
    const invalidCredentials = new Error("Decentro credentials are not valid JSON or could not be decrypted.");
    invalidCredentials.code = "DECENTRO_CREDENTIALS_INVALID";
    throw invalidCredentials;
  }
}

async function credentialsFor(res, getCredentials, requiredFields) {
  let credentials;
  try {
    credentials = await getCredentials();
  } catch (error) {
    if (error.code === "API_KEY_VAULT_UNAVAILABLE") {
      res.status(503).json({ message: "Secure API key storage is not configured on the backend." });
      return null;
    }
    if (error.code === "DECENTRO_CREDENTIALS_INVALID") {
      res.status(503).json({ message: "Decentro credentials are invalid. Replace the encrypted credential bundle in Admin > API management." });
      return null;
    }
    throw error;
  }
  if (!credentials) {
    res.status(503).json({ message: "Decentro credentials are not configured in Admin > API management." });
    return null;
  }
  const environment = credentials.environment || "staging";
  if (!Object.prototype.hasOwnProperty.call(decentroHosts, environment) ||
      requiredFields.some(field => typeof credentials[field] !== "string" || !credentials[field].trim())) {
    res.status(503).json({ message: "The Decentro credential bundle is missing required values or has an invalid environment." });
    return null;
  }
  return credentials;
}

async function callDecentro(fetchImpl, credentials, path, body, requiredFields) {
  const headers = { "Content-Type": "application/json", Accept: "application/json" };
  for (const field of requiredFields) {
    if (field === "accounts_module_secret") headers.module_secret = credentials[field];
    else if (field === "core_banking_module_secret") headers.module_secret = credentials[field];
    else headers[field] = credentials[field];
  }
  let response;
  try {
    response = await fetchImpl(`${decentroHosts[credentials.environment || "staging"]}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw new VerificationProviderError(502, "Verification provider is unavailable. No verification result was recorded.");
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new VerificationProviderError(502, "Verification provider returned an unreadable response.");
  }
  if (!response.ok || !result || typeof result !== "object" || Array.isArray(result)) {
    throw new VerificationProviderError(502, "Verification provider could not complete this request.");
  }
  return result;
}

function isPastDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && value < new Date().toISOString().slice(0, 10);
}

function handleVerificationError(error, res, next) {
  if (error instanceof VerificationProviderError) {
    return res.status(error.status).json({ message: error.message });
  }
  return next(error);
}

class VerificationProviderError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

module.exports = { createVerificationRouter };
