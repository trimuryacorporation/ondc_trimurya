const mongoose = require("mongoose");

const ondcConfigSchema = new mongoose.Schema({
  configId: { type: String, required: true, unique: true, default: "default" },
  environment: { type: String, required: true, enum: ["preprod", "production"] },
  subscriberId: { type: String, required: true, trim: true, maxlength: 255 },
  uniqueKeyId: { type: String, required: true, trim: true, maxlength: 128 },
  gatewayUrl: { type: String, required: true, trim: true, maxlength: 300 },
  callbackUrl: { type: String, required: true, trim: true, maxlength: 300 },
  signingPrivateKeyCiphertext: { type: String, select: false },
  signingPrivateKeyIv: { type: String, select: false },
  signingPrivateKeyAuthTag: { type: String, select: false },
  signingPublicKey: { type: String, default: "" },
  encryptionPrivateKeyCiphertext: { type: String, select: false },
  encryptionPrivateKeyIv: { type: String, select: false },
  encryptionPrivateKeyAuthTag: { type: String, select: false },
  encryptionPublicKey: { type: String, default: "" },
  keyGeneratedAt: { type: Date, default: null },
  subscriptionStatus: {
    type: String,
    enum: ["not_started", "pending", "acknowledged", "rejected", "unknown"],
    default: "not_started"
  },
  subscriptionRequestId: { type: String, default: "" },
  subscriptionResponseMessage: { type: String, default: "" },
  subscriptionSubmittedAt: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model("OndcConfig", ondcConfigSchema);
