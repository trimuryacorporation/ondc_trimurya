const express = require("express");
const Order = require("../models/Order");

const router = express.Router();
const allowedStatuses = ["Pickup pending", "Rider assigned", "In transit", "Delivered", "Cancelled"];

router.get("/", async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.status && allowedStatuses.includes(req.query.status)) filter.status = req.query.status;
    if (req.query.channel && ["Direct", "ONDC"].includes(req.query.channel)) filter.channel = req.query.channel;
    if (req.query.search) filter.$or = [
      { orderId: new RegExp(escapeRegex(req.query.search), "i") },
      { customer: new RegExp(escapeRegex(req.query.search), "i") },
      { route: new RegExp(escapeRegex(req.query.search), "i") }
    ];
    const orders = await Order.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    res.json(orders.map(shapeOrder));
  } catch (error) { next(error); }
});

router.post("/", async (req, res, next) => {
  try {
    const { customer, route, type, amount, channel, phone } = req.body;
    if (!customer || !route || !Number.isFinite(Number(amount)) || Number(amount) < 1) {
      return res.status(400).json({ message: "Customer, route and a positive delivery fee are required." });
    }
    const order = await Order.create({
      orderId: req.body.orderId || `TRM-${Date.now().toString().slice(-7)}`,
      customer, route, type: type || "Parcel", amount: Number(amount), channel: channel === "ONDC" ? "ONDC" : "Direct", phone
    });
    res.status(201).json(shapeOrder(order.toObject()));
  } catch (error) { next(error); }
});

router.patch("/:orderId", async (req, res, next) => {
  try {
    const update = {};
    if (req.body.status) {
      if (!allowedStatuses.includes(req.body.status)) return res.status(400).json({ message: "Invalid order status." });
      update.status = req.body.status;
    }
    if (typeof req.body.rider === "string") update.rider = req.body.rider;
    if (!Object.keys(update).length) return res.status(400).json({ message: "Provide a valid status or rider update." });
    const order = await Order.findOneAndUpdate({ orderId: req.params.orderId }, update, { new: true, runValidators: true }).lean();
    if (!order) return res.status(404).json({ message: "Order not found." });
    res.json(shapeOrder(order));
  } catch (error) { next(error); }
});

function shapeOrder(order) {
  return { ...order, _id: undefined, __v: undefined, time: new Date(order.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) };
}
function escapeRegex(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

module.exports = router;
