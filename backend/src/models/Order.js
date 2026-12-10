const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema({
  orderId: { type: String, required: true, unique: true, trim: true },
  customer: { type: String, required: true, trim: true },
  phone: { type: String, default: "" },
  route: { type: String, required: true, trim: true },
  type: { type: String, default: "Parcel" },
  amount: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["Pickup pending", "Rider assigned", "In transit", "Delivered", "Cancelled"], default: "Pickup pending" },
  rider: { type: String, default: "Assigning rider" },
  channel: { type: String, enum: ["Direct", "ONDC"], default: "Direct" },
  scheduledAt: { type: Date },
  createdAt: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model("Order", orderSchema);
