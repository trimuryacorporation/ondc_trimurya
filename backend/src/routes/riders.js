const express = require("express");
const Rider = require("../models/Rider");
const router = express.Router();

router.get("/", async (req, res, next) => {
  try {
    const riders = await Rider.find().select("-panName -panNumber -upiAccount -upiId").sort({ deliveries: -1 }).limit(300).lean();
    res.json(riders.map(({ _id, __v, ...rider }) => rider));
  } catch (error) { next(error); }
});

router.post("/", async (req, res, next) => {
  try {
    const { name, phone, area, vehicle } = req.body;
    if (!name || !phone || !area) return res.status(400).json({ message: "Name, phone and service area are required." });
    const code = req.body.code || `R-${Date.now().toString().slice(-4)}`;
    const rider = await Rider.create({ name, code, phone, area, vehicle: vehicle || "Two-wheeler", initials: name.split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase() });
    res.status(201).json(rider);
  } catch (error) { next(error); }
});

router.patch("/:code", async (req, res, next) => {
  try {
    const updates = {};
    if (req.body.status) {
      if (!["Available", "On delivery", "Offline"].includes(req.body.status)) return res.status(400).json({ message: "Invalid rider status." });
      updates.status = req.body.status;
    }
    if (!Object.keys(updates).length) return res.status(400).json({ message: "Provide a valid rider update." });
    const rider = await Rider.findOneAndUpdate({ code: req.params.code }, updates, { new: true, runValidators: true }).select("-panName -panNumber -upiAccount -upiId").lean();
    if (!rider) return res.status(404).json({ message: "Rider not found." });
    const { _id, __v, ...result } = rider;
    res.json(result);
  } catch (error) { next(error); }
});

module.exports = router;
