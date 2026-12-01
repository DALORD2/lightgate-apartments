const requiredVariables = [
  "DATABASE_URL",
  "JWT_SECRET",
  "TOTP_ENCRYPTION_KEY",
  "JWT_EXPIRES_IN",
  "PAYMENT_SECRET_KEY",
  "PAYMENT_PUBLIC_KEY",
  "PAYMENT_WEBHOOK_SECRET",
  "FRONTEND_URL",
  "BACKEND_URL",
  "NODE_ENV",
  "PORT",
];

function validateEnv(env = process.env) {
  const missing = requiredVariables.filter((name) => !env[name]?.trim());

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}. Copy .env.example to .env and fill in the values.`,
    );
  }

  if (env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters.");
  }

  if (!/^[a-fA-F0-9]{64}$/.test(env.TOTP_ENCRYPTION_KEY)) {
    throw new Error(
      "TOTP_ENCRYPTION_KEY must be exactly 64 hexadecimal characters.",
    );
  }

  return env;
}

module.exports = { validateEnv, requiredVariables };
