const express = require("express");
const Order = require("../models/Order");
const Rider = require("../models/Rider");
const router = express.Router();

router.get("/", async (_req, res, next) => {
  try {
    const [totalOrders, activeDeliveries, availableRiders, offlineRiders, totals] = await Promise.all([
      Order.countDocuments(),
      Order.countDocuments({ status: { $nin: ["Delivered", "Cancelled"] } }),
      Rider.countDocuments({ status: "Available" }),
      Rider.countDocuments({ status: "Offline" }),
      Order.aggregate([{ $match: { status: { $ne: "Cancelled" } } }, { $group: { _id: null, revenue: { $sum: "$amount" } } }])
    ]);
    res.json({ metrics: { totalOrders, activeDeliveries, availableRiders, offlineRiders, revenue: totals[0]?.revenue || 0 } });
  } catch (error) { next(error); }
});

module.exports = router;
