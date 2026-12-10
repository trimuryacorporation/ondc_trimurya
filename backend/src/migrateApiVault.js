require("dotenv").config();
const mongoose = require("mongoose");
const ApiIntegration = require("./models/ApiIntegration");
const OndcConfig = require("./models/OndcConfig");
const { decryptApiKey, encryptApiKey, getLegacyEncryptionKey, getLocalEncryptionKey } = require("./utils/apiKeyVault");

function encryptedFields(record, prefix) {
  return {
    apiKeyCiphertext: record[`${prefix}Ciphertext`],
    apiKeyIv: record[`${prefix}Iv`],
    apiKeyAuthTag: record[`${prefix}AuthTag`]
  };
}

async function reencryptField(model, record, prefix, sourceKey, targetKey) {
  const encrypted = encryptedFields(record, prefix);
  if (!encrypted.apiKeyCiphertext || !encrypted.apiKeyIv || !encrypted.apiKeyAuthTag) return false;
  let secret;
  try {
    secret = decryptApiKey(encrypted, sourceKey);
  } catch {
    try {
      decryptApiKey(encrypted, targetKey);
      return false;
    } catch {
      throw new Error("An encrypted credential could not be opened with either vault key.");
    }
  }
  const replacement = encryptApiKey(secret, targetKey);
  await model.updateOne(
    { _id: record._id },
    {
      $set: {
        [`${prefix}Ciphertext`]: replacement.apiKeyCiphertext,
        [`${prefix}Iv`]: replacement.apiKeyIv,
        [`${prefix}AuthTag`]: replacement.apiKeyAuthTag
      }
    }
  );
  return true;
}

async function migrateApiVault() {
  if (!process.env.MONGODB_URI || !process.env.API_KEY_ENCRYPTION_KEY) {
    throw new Error("MongoDB and the existing vault key must be configured for migration.");
  }

  const sourceKey = getLegacyEncryptionKey();
  const targetKey = getLocalEncryptionKey();
  await mongoose.connect(process.env.MONGODB_URI);

  const integrations = await ApiIntegration.find()
    .select("+apiKeyCiphertext +apiKeyIv +apiKeyAuthTag")
    .lean();
  const ondcConfigs = await OndcConfig.find()
    .select(
      "+signingPrivateKeyCiphertext +signingPrivateKeyIv +signingPrivateKeyAuthTag " +
      "+encryptionPrivateKeyCiphertext +encryptionPrivateKeyIv +encryptionPrivateKeyAuthTag"
    )
    .lean();

  let migrated = 0;
  for (const integration of integrations) {
    if (await reencryptField(ApiIntegration, integration, "apiKey", sourceKey, targetKey)) migrated += 1;
  }
  for (const config of ondcConfigs) {
    if (await reencryptField(OndcConfig, config, "signingPrivateKey", sourceKey, targetKey)) migrated += 1;
    if (await reencryptField(OndcConfig, config, "encryptionPrivateKey", sourceKey, targetKey)) migrated += 1;
  }

  console.log(`Encrypted credentials moved to the local vault: ${migrated}.`);
}

migrateApiVault()
  .catch(() => {
    console.error("API vault migration failed. The old .env key has not been removed.");
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
