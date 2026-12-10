const mongoose = require("mongoose");

const riderCredentialSchema = new mongoose.Schema({
  riderCode: { type: String, required: true, unique: true, ref: "Rider" },
  phoneNormalized: { type: String, required: true, unique: true, match: /^[0-9]{10}$/ },
  passwordHash: { type: String, required: true, select: false }
}, { timestamps: true });

module.exports = mongoose.model("RiderCredential", riderCredentialSchema);
