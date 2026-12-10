const mongoose = require("mongoose");

const apiIntegrationSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, unique: true, maxlength: 80 },
  category: { type: String, required: true, enum: ["payments", "identity", "maps", "delivery", "messaging", "other"] },
  baseUrl: { type: String, required: true, trim: true, maxlength: 300 },
  docsUrl: { type: String, trim: true, default: "", maxlength: 300 },
  description: { type: String, trim: true, default: "", maxlength: 200 },
  apiKeyConfigured: { type: Boolean, default: false },
  apiKeyCiphertext: { type: String, select: false },
  apiKeyIv: { type: String, select: false },
  apiKeyAuthTag: { type: String, select: false },
  createdAt: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model("ApiIntegration", apiIntegrationSchema);
