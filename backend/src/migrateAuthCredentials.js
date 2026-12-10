require("dotenv").config();
const mongoose = require("mongoose");
const AdminUser = require("./models/AdminUser");
const Rider = require("./models/Rider");
const RiderCredential = require("./models/RiderCredential");
const { hashPassword } = require("./utils/passwordHash");
const { normalizePhone } = require("./auth");

function promptValue(label, { secret = false, defaultValue = "" } = {}) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return Promise.reject(new Error("Interactive credential setup requires a terminal."));
  }
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    let value = "";
    let settled = false;
    const wasRaw = input.isRaw;
    process.stdout.write(label);
    input.setRawMode(true);
    input.resume();

    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      input.removeListener("data", onData);
      input.setRawMode(wasRaw || false);
      input.pause();
      process.stdout.write("\r\n");
      if (error) reject(error);
      else resolve(result);
    };

    const onData = chunk => {
      for (const character of chunk.toString("utf8")) {
        if (character === "\u0003") return finish(new Error("Credential setup cancelled."));
        if (character === "\r" || character === "\n") {
          return finish(null, value || defaultValue);
        }
        if (character === "\u007f" || character === "\b") {
          if (value) {
            value = value.slice(0, -1);
            process.stdout.write("\b \b");
          }
        } else if (character >= " ") {
          value += character;
          process.stdout.write(secret ? "*" : character);
        }
      }
    };
    input.on("data", onData);
  });
}

async function migrateAuthCredentials() {
  const reset = process.argv.includes("--reset");
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required to migrate credentials.");
  await mongoose.connect(process.env.MONGODB_URI);
  await Promise.all([AdminUser.init(), RiderCredential.init()]);

  const defaultUserId = (process.env.ADMIN_USER_ID || "admin").trim();
  if (!reset && await AdminUser.exists({ userId: defaultUserId }) && await RiderCredential.countDocuments() > 0) {
    console.log("Admin and Rider credential records are already present in MongoDB.");
    return;
  }

  const userId = (process.env.ADMIN_USER_ID || await promptValue("Admin user ID [admin]: ", { defaultValue: "admin" })).trim();
  const existingAdmin = await AdminUser.exists({ userId });

  const adminPassword = reset || !existingAdmin
    ? process.env.ADMIN_PASSWORD || await promptValue("Admin password (hidden): ", { secret: true })
    : "";
  const riderPhone = process.env.RIDER_USER_PHONE || await promptValue("Phone number on the Rider record: ");
  const normalizedPhone = normalizePhone(riderPhone);
  if (!/^[0-9]{10}$/.test(normalizedPhone)) {
    throw new Error("The entered Rider phone must be a valid 10-digit number.");
  }
  const riders = await Rider.find().select("code phone").lean();
  const matches = riders.filter(rider => normalizePhone(rider.phone) === normalizedPhone);
  if (matches.length !== 1) {
    throw new Error("The entered Rider phone must match exactly one Rider record.");
  }

  const existingRiderCredential = await RiderCredential.exists({ riderCode: matches[0].code });
  const riderPassword = reset || !existingRiderCredential
    ? process.env.RIDER_PASSWORD || await promptValue("Rider password (hidden): ", { secret: true })
    : "";

  if (!userId || (reset || !existingAdmin) && !adminPassword || (reset || !existingRiderCredential) && !riderPassword) {
    throw new Error("Admin ID and passwords must be valid before migration.");
  }

  if (reset || !existingAdmin) {
    await AdminUser.updateOne(
      { userId },
      { $set: { userId, passwordHash: hashPassword(adminPassword) } },
      { upsert: true, runValidators: true }
    );
  }
  const riderUpdate = {
    $set: {
      riderCode: matches[0].code,
      phoneNormalized: normalizedPhone,
      ...(reset || !existingRiderCredential ? { passwordHash: hashPassword(riderPassword) } : {})
    }
  };
  await RiderCredential.updateOne(
    { riderCode: matches[0].code },
    riderUpdate,
    { upsert: true, runValidators: true }
  );

  console.log(reset ? "Admin and Rider passwords updated in MongoDB." : "Admin and Rider credential records are ready in MongoDB.");
}

migrateAuthCredentials()
  .catch(() => {
    console.error("Credential migration failed. Check MongoDB connectivity and confirm exactly one Rider record matches the configured phone.");
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
