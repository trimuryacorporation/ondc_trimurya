const express = require("express");
const ApiIntegration = require("../models/ApiIntegration");
const { encryptApiKey } = require("../utils/apiKeyVault");

const categories = ["payments", "identity", "maps", "delivery", "messaging", "other"];

function createApiIntegrationsRouter({
  listIntegrations = () => ApiIntegration.find().sort({ createdAt: -1 }).lean(),
  createIntegration = values => ApiIntegration.create(values),
  updateIntegrationKey = (id, encryptedKey) => ApiIntegration.findByIdAndUpdate(
    id,
    { $set: { ...encryptedKey, apiKeyConfigured: true } },
    { new: true, runValidators: true }
  )
} = {}) {
  const router = express.Router();

  router.get("/", async (_req, res, next) => {
    try {
      const integrations = await listIntegrations();
      res.json(integrations.map(shapeIntegration));
    } catch (error) { next(error); }
  });

  router.post("/", async (req, res, next) => {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const allowedFields = ["name", "category", "baseUrl", "docsUrl", "description", "apiKey"];
    if (Object.keys(body).some(field => !allowedFields.includes(field))) {
      return res.status(400).json({ message: "Only API metadata and an optional API key can be saved." });
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const category = typeof body.category === "string" ? body.category : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    if (name.length < 2 || name.length > 80) return res.status(400).json({ message: "API name must be between 2 and 80 characters." });
    if (!categories.includes(category)) return res.status(400).json({ message: "Choose a valid API category." });
    if (description.length > 200) return res.status(400).json({ message: "Description must be 200 characters or fewer." });

    const baseUrl = normalizeHttpsUrl(body.baseUrl);
    if (!baseUrl) return res.status(400).json({ message: "Base URL must be a valid HTTPS URL without credentials or query parameters." });
    const docsUrl = body.docsUrl ? normalizeHttpsUrl(body.docsUrl) : "";
    if (body.docsUrl && !docsUrl) return res.status(400).json({ message: "Documentation URL must be a valid HTTPS URL without credentials or query parameters." });

    const hasApiKey = Object.prototype.hasOwnProperty.call(body, "apiKey");
    if (hasApiKey && typeof body.apiKey !== "string") return res.status(400).json({ message: "API key must be text." });
    const apiKey = hasApiKey ? body.apiKey.trim() : "";
    if (hasApiKey && (!apiKey || apiKey.length > 2048)) {
      return res.status(400).json({ message: "API key must be between 1 and 2048 characters." });
    }

    try {
      const encryptedKey = apiKey ? encryptApiKey(apiKey) : {};
      const integration = await createIntegration({
        name, category, baseUrl, docsUrl, description,
        ...encryptedKey,
        apiKeyConfigured: Boolean(apiKey)
      });
      return res.status(201).json(shapeIntegration(integration));
    } catch (error) {
      if (error.code === "API_KEY_VAULT_UNAVAILABLE") {
        return res.status(503).json({ message: "Secure API key storage is unavailable. Check permissions for backend/.private." });
      }
      return next(error);
    }
  });

  router.put("/:id/api-key", async (req, res, next) => {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    if (Object.keys(body).some(field => field !== "apiKey") || typeof body.apiKey !== "string") {
      return res.status(400).json({ message: "Provide only an API key." });
    }
    const apiKey = body.apiKey.trim();
    if (!apiKey || apiKey.length > 2048) {
      return res.status(400).json({ message: "API key must be between 1 and 2048 characters." });
    }

    try {
      const integration = await updateIntegrationKey(req.params.id, encryptApiKey(apiKey));
      if (!integration) return res.status(404).json({ message: "API integration not found." });
      return res.json(shapeIntegration(integration));
    } catch (error) {
      if (error.code === "API_KEY_VAULT_UNAVAILABLE") {
        return res.status(503).json({ message: "Secure API key storage is unavailable. Check permissions for backend/.private." });
      }
      return next(error);
    }
  });

  return router;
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

function shapeIntegration(integration) {
  return {
    id: String(integration._id || integration.id),
    name: integration.name,
    category: integration.category,
    baseUrl: integration.baseUrl,
    docsUrl: integration.docsUrl || "",
    description: integration.description || "",
    apiKeyConfigured: Boolean(integration.apiKeyConfigured),
    createdAt: integration.createdAt
  };
}

module.exports = { createApiIntegrationsRouter };
