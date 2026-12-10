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
  encryptionPrivateKeyCiphertext: { type: String, select: false },
  encryptionPrivateKeyIv: { type: String, select: false },
  encryptionPrivateKeyAuthTag: { type: String, select: false }
}, { timestamps: true });

module.exports = mongoose.model("OndcConfig", ondcConfigSchema);
