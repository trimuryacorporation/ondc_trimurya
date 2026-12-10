const mongoose = require("mongoose");

const riderSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, unique: true },
  initials: { type: String, default: "" },
  phone: { type: String, default: "" },
  area: { type: String, default: "" },
  panName: { type: String, trim: true, default: "", maxlength: 100, select: false },
  panNumber: { type: String, trim: true, default: "", maxlength: 10, select: false },
  upiAccount: { type: String, trim: true, default: "", maxlength: 120, select: false },
  upiId: { type: String, trim: true, default: "", maxlength: 150, select: false },
  paymentMethod: { type: String, enum: ["upi", "bank"], default: "upi", select: false },
  bankAccountNumber: { type: String, trim: true, default: "", maxlength: 18, select: false },
  bankIfsc: { type: String, trim: true, uppercase: true, default: "", maxlength: 11, select: false },
  status: { type: String, enum: ["Available", "On delivery", "Offline"], default: "Offline" },
  rating: { type: Number, default: 5, min: 0, max: 5 },
  deliveries: { type: Number, default: 0, min: 0 },
  vehicle: { type: String, default: "Two-wheeler" },
  earningsToday: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model("Rider", riderSchema);
