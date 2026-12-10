const mongoose = require("mongoose");

const adminUserSchema = new mongoose.Schema({
  userId: { type: String, required: true, trim: true, unique: true, maxlength: 80 },
  passwordHash: { type: String, required: true, select: false }
}, { timestamps: true });

module.exports = mongoose.model("AdminUser", adminUserSchema);
