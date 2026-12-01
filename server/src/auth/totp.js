const crypto = require("crypto");
const speakeasy = require("speakeasy");

function getEncryptionKey() {
  const key = Buffer.from(process.env.TOTP_ENCRYPTION_KEY || "", "hex");
  if (key.length !== 32) {
    throw new Error(
      "TOTP_ENCRYPTION_KEY must be exactly 64 hexadecimal characters.",
    );
  }
  return key;
}

function encryptTotpSecret(secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);

  return [
    iv.toString("base64"),
    cipher.getAuthTag().toString("base64"),
    ciphertext.toString("base64"),
  ].join(".");
}

function decryptTotpSecret(encryptedSecret) {
  const [encodedIv, encodedTag, encodedCiphertext] = encryptedSecret.split(".");
  if (!encodedIv || !encodedTag || !encodedCiphertext) {
    throw new Error("Stored authenticator secret is malformed.");
  }

  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(encodedIv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(encodedTag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

function generateTotpSecret(email) {
  return speakeasy.generateSecret({
    length: 20,
    name: email,
    issuer: "Lightgate Apartments",
  });
}

function verifyTotpCode(secret, code) {
  return (
    /^\d{6}$/.test(code) &&
    speakeasy.totp.verify({
      secret,
      encoding: "base32",
      token: code,
      window: 1,
    })
  );
}

function generateRecoveryCodes() {
  return Array.from({ length: 8 }, () =>
    crypto
      .randomBytes(8)
      .toString("hex")
      .toUpperCase()
      .match(/.{4}/g)
      .join("-"),
  );
}

function hashRecoveryCode(code) {
  const normalized = code.replace(/[-\s]/g, "").toUpperCase();
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

module.exports = {
  encryptTotpSecret,
  decryptTotpSecret,
  generateTotpSecret,
  verifyTotpCode,
  generateRecoveryCodes,
  hashRecoveryCode,
};
