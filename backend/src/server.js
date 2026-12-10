require("dotenv").config();
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const ordersRouter = require("./routes/orders");
const ridersRouter = require("./routes/riders");
const dashboardRouter = require("./routes/dashboard");
const { createApiIntegrationsRouter } = require("./routes/apiIntegrations");
const { createOndcConfigRouter } = require("./routes/ondcConfig");
const { createOndcOnboardingRouter } = require("./routes/ondcOnboarding");
const { createOndcCallbacksRouter } = require("./routes/ondcCallbacks");
const { createVerificationRouter } = require("./routes/verification");
const { createAdminAuth, createRiderAuth } = require("./auth");

const app = express();
const port = Number(process.env.PORT) || 5000;
const { router: authRouter, requireAdmin } = createAdminAuth();
const { router: riderAuthRouter, requireRider } = createRiderAuth();
const localOrigins = ["http://localhost:5173", "http://localhost:5174", "http://localhost:5175"];
const productionOrigins = ["https://ondc-trimurya.vercel.app"];
const configuredOrigins = (process.env.CLIENT_ORIGIN || process.env.FRONTEND_ORIGIN || "").split(",").map(value => value.trim()).filter(Boolean);
const allowedOrigins = [...new Set([...localOrigins, ...productionOrigins, ...configuredOrigins])];

app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.get("/", (_req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;
  res.set("Cache-Control", "no-store");
  res.json({
    service: "Trimurya Logistics API",
    status: databaseConnected ? "ok" : "database_disconnected",
    health: "/api/health",
    message: "Backend API is running separately from the web app."
  });
});
app.get("/api/health", (_req, res) => res.json({ status: mongoose.connection.readyState === 1 ? "ok" : "database_disconnected", database: mongoose.connection.readyState === 1 ? "connected" : "disconnected" }));
app.use("/api/auth", authRouter);
app.use("/api/auth/rider", riderAuthRouter);
app.use("/api/verification", requireRider, createVerificationRouter());
app.use("/api/integrations", requireAdmin, createApiIntegrationsRouter());
app.use("/api/ondc", requireAdmin, createOndcConfigRouter());
app.use("/api/ondc", requireAdmin, createOndcOnboardingRouter());
app.use("/ondc", createOndcCallbacksRouter());
app.use("/api/dashboard", requireAdmin, dashboardRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/riders", ridersRouter);
app.use((error, _req, res, _next) => {
  console.error(error);
  if (error.code === 11000) return res.status(409).json({ message: "That record already exists." });
  if (error.name === "ValidationError") return res.status(400).json({ message: error.message });
  res.status(500).json({ message: "An unexpected server error occurred." });
});

async function start() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required. Copy backend/.env.example to backend/.env and configure MongoDB.");
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("Connected to MongoDB.");
  app.listen(port, () => console.log(`Trimurya API listening on http://localhost:${port}`));
}

start().catch(error => { console.error("Server startup failed:", error.message); process.exit(1); });
