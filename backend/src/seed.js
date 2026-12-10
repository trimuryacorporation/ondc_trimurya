require("dotenv").config();
const mongoose = require("mongoose");
const Order = require("./models/Order");
const Rider = require("./models/Rider");

const orders = [
  { orderId: "TRM-28419", customer: "Aarav Mehta", route: "Bandra West → BKC, Mumbai", type: "Document", amount: 149, status: "In transit", rider: "Rohan Patil", channel: "Direct", createdAt: new Date("2025-05-12T14:42:00+05:30") },
  { orderId: "TRM-28418", customer: "Priya Nair", route: "Indiranagar → Koramangala, Bengaluru", type: "Electronics", amount: 228, status: "Pickup pending", rider: "Sahil Khan", channel: "ONDC", createdAt: new Date("2025-05-12T14:38:00+05:30") },
  { orderId: "TRM-28417", customer: "Kabir Shah", route: "Satellite → Navrangpura, Ahmedabad", type: "Apparel", amount: 112, status: "Delivered", rider: "Dhruv Joshi", channel: "Direct", createdAt: new Date("2025-05-12T14:25:00+05:30") },
  { orderId: "TRM-28416", customer: "Ananya Rao", route: "Jubilee Hills → HITEC City, Hyderabad", type: "Home & living", amount: 185, status: "Rider assigned", rider: "Manoj Reddy", channel: "ONDC", createdAt: new Date("2025-05-12T14:14:00+05:30") },
  { orderId: "TRM-28415", customer: "Ishaan Kapoor", route: "Connaught Place → Saket, Delhi", type: "Documents", amount: 156, status: "Delivered", rider: "Arjun Singh", channel: "Direct", createdAt: new Date("2025-05-12T13:58:00+05:30") }
];
const riders = [
  { name: "Rohan Patil", code: "R-0924", initials: "RP", phone: "+91 98765 43210", area: "Bandra, Mumbai", status: "On delivery", rating: 4.9, deliveries: 14, vehicle: "Two-wheeler", earningsToday: 1248 },
  { name: "Sahil Khan", code: "R-0812", initials: "SK", phone: "+91 98201 23456", area: "Indiranagar, Bengaluru", status: "Available", rating: 4.8, deliveries: 21, vehicle: "Two-wheeler", earningsToday: 1680 },
  { name: "Dhruv Joshi", code: "R-0741", initials: "DJ", phone: "+91 98980 12345", area: "Navrangpura, Ahmedabad", status: "Available", rating: 5.0, deliveries: 18, vehicle: "Two-wheeler", earningsToday: 1420 },
  { name: "Manoj Reddy", code: "R-1076", initials: "MR", phone: "+91 98490 56789", area: "HITEC City, Hyderabad", status: "On delivery", rating: 4.7, deliveries: 12, vehicle: "Two-wheeler", earningsToday: 980 },
  { name: "Arjun Singh", code: "R-0633", initials: "AS", phone: "+91 98100 24680", area: "Saket, Delhi", status: "Offline", rating: 4.9, deliveries: 16, vehicle: "Two-wheeler", earningsToday: 1150 }
];

async function seed() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not configured. Copy .env.example to .env and set the connection string.");
  await mongoose.connect(uri);
  await Order.bulkWrite(orders.map(order => ({ updateOne: { filter: { orderId: order.orderId }, update: { $setOnInsert: order }, upsert: true } })));
  await Rider.bulkWrite(riders.map(rider => ({ updateOne: { filter: { code: rider.code }, update: { $setOnInsert: rider }, upsert: true } })));
  console.log("Demo orders and riders are ready.");
  await mongoose.disconnect();
}

seed().catch(error => { console.error("Seed failed:", error.message); process.exitCode = 1; });
