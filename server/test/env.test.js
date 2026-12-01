const { validateEnv } = require("../src/config/env");

describe("environment validation", () => {
  it("rejects a JWT secret shorter than 32 characters", () => {
    const env = {
      DATABASE_URL: "postgresql://example",
      JWT_SECRET: "too-short",
      TOTP_ENCRYPTION_KEY: "a".repeat(64),
      JWT_EXPIRES_IN: "15m",
      PAYMENT_SECRET_KEY: "secret",
      PAYMENT_PUBLIC_KEY: "public",
      PAYMENT_WEBHOOK_SECRET: "webhook",
      FRONTEND_URL: "http://localhost:5173",
      BACKEND_URL: "http://localhost:3000",
      NODE_ENV: "development",
      PORT: "3000",
    };

    expect(() => validateEnv(env)).toThrow(
      "JWT_SECRET must be at least 32 characters",
    );
  });

  it("requires a 32-byte hexadecimal TOTP encryption key", () => {
    const env = {
      DATABASE_URL: "postgresql://example",
      JWT_SECRET: "a".repeat(32),
      TOTP_ENCRYPTION_KEY: "invalid",
      JWT_EXPIRES_IN: "15m",
      PAYMENT_SECRET_KEY: "secret",
      PAYMENT_PUBLIC_KEY: "public",
      PAYMENT_WEBHOOK_SECRET: "webhook",
      FRONTEND_URL: "http://localhost:5173",
      BACKEND_URL: "http://localhost:3000",
      NODE_ENV: "development",
      PORT: "3000",
    };

    expect(() => validateEnv(env)).toThrow(
      "TOTP_ENCRYPTION_KEY must be exactly 64 hexadecimal characters",
    );
  });
});
