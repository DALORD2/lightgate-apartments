const crypto = require("crypto");
const express = require("express");
const jwt = require("jsonwebtoken");
const QRCode = require("qrcode");
const { z, validateBody } = require("../middleware/validation");
const { requireAuth, SESSION_COOKIE } = require("../middleware/auth");
const {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  authCookieOptions,
} = require("../auth/tokens");
const {
  encryptTotpSecret,
  decryptTotpSecret,
  generateTotpSecret,
  verifyTotpCode,
  generateRecoveryCodes,
  hashRecoveryCode,
} = require("../auth/totp");

const PENDING_COOKIE = "lightgate_admin_pending";
const PENDING_MAX_AGE = 10 * 60 * 1000;

const emailSchema = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((email) => email.toLowerCase());
const passwordSchema = z
  .string()
  .min(12)
  .max(72)
  .refine((password) => Buffer.byteLength(password, "utf8") <= 72);

const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1)
    .max(72)
    .refine((password) => Buffer.byteLength(password, "utf8") <= 72),
});

const signupSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  inviteToken: z.string().min(32).max(128),
});

const codeSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
});

const loginCodeSchema = z
  .object({
    code: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
    recoveryCode: z.string().min(8).max(32).optional(),
  })
  .refine((value) => Boolean(value.code) !== Boolean(value.recoveryCode));

function hashInviteToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function setPendingCookie(res, id, purpose) {
  res.cookie(
    PENDING_COOKIE,
    signToken({ sub: id, purpose }, { expiresIn: "10m" }),
    {
      ...authCookieOptions(),
      path: "/api/auth",
      maxAge: PENDING_MAX_AGE,
    },
  );
}

function clearPendingCookie(res) {
  res.clearCookie(PENDING_COOKIE, {
    ...authCookieOptions(),
    path: "/api/auth",
  });
}

function readPendingAdmin(req, purpose) {
  const token = req.cookies?.[PENDING_COOKIE];
  if (!token) return null;

  try {
    const payload = verifyToken(token);
    return payload.purpose === purpose && typeof payload.sub === "string"
      ? payload
      : null;
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) return null;
    throw error;
  }
}

function setSessionCookie(res, admin) {
  res.cookie(
    SESSION_COOKIE,
    signToken({ sub: admin.id, roles: ["admin"], purpose: "session" }),
    authCookieOptions(),
  );
}

function publicAdmin(admin) {
  return { id: admin.id, email: admin.email };
}

function issueSetupStep(res, admin) {
  setPendingCookie(res, admin.id, "totp_setup");
}

function createAuthRouter({ repository }) {
  const router = express.Router();

  router.post("/signup", validateBody(signupSchema), async (req, res) => {
    const { email, password, inviteToken } = req.validatedBody;
    const result = await repository.registerWithInvite({
      id: crypto.randomUUID(),
      email,
      passwordHash: await hashPassword(password),
      tokenHash: hashInviteToken(inviteToken),
    });

    if (result.status === "invalid_invite") {
      return res
        .status(400)
        .json({ error: "Invitation is invalid or expired." });
    }
    if (result.status === "existing_admin") {
      return res
        .status(409)
        .json({ error: "An admin account already exists for this email." });
    }

    issueSetupStep(res, result.admin);
    return res.status(201).json({ next: "authenticator_setup" });
  });

  router.post("/login", validateBody(loginSchema), async (req, res) => {
    const { email, password } = req.validatedBody;
    const admin = await repository.findByEmail(email);
    if (!admin || !(await verifyPassword(password, admin.password_hash))) {
      return res.status(401).json({ error: "Email or password is incorrect." });
    }

    if (!admin.totp_enabled) {
      issueSetupStep(res, admin);
      return res.json({ next: "authenticator_setup" });
    }

    setPendingCookie(res, admin.id, "totp_login");
    return res.json({ next: "authenticator_code" });
  });

  router.get("/totp/setup", async (req, res) => {
    const pending = readPendingAdmin(req, "totp_setup");
    if (!pending)
      return res
        .status(401)
        .json({ error: "Authenticator setup session expired." });

    const admin = await repository.findById(pending.sub);
    if (!admin || admin.totp_enabled) {
      return res
        .status(409)
        .json({ error: "Authenticator setup is not available." });
    }

    const secret = generateTotpSecret(admin.email);
    const saved = await repository.saveTotpSecret(
      admin.id,
      encryptTotpSecret(secret.base32),
    );
    if (!saved)
      return res
        .status(409)
        .json({ error: "Authenticator setup is not available." });

    return res.json({
      secret: secret.base32,
      qrCodeDataUrl: await QRCode.toDataURL(secret.otpauth_url),
    });
  });

  router.post(
    "/totp/setup/verify",
    validateBody(codeSchema),
    async (req, res) => {
      const pending = readPendingAdmin(req, "totp_setup");
      if (!pending)
        return res
          .status(401)
          .json({ error: "Authenticator setup session expired." });

      const admin = await repository.findById(pending.sub);
      if (!admin?.totp_secret_encrypted || admin.totp_enabled) {
        return res
          .status(409)
          .json({ error: "Authenticator setup is not available." });
      }

      const secret = decryptTotpSecret(admin.totp_secret_encrypted);
      if (!verifyTotpCode(secret, req.validatedBody.code)) {
        return res
          .status(400)
          .json({ error: "Authenticator code is invalid." });
      }

      const recoveryCodes = generateRecoveryCodes();
      const enabled = await repository.enableTotp(
        admin.id,
        recoveryCodes.map(hashRecoveryCode),
      );
      if (!enabled)
        return res
          .status(409)
          .json({ error: "Authenticator setup is not available." });

      setSessionCookie(res, admin);
      clearPendingCookie(res);
      return res.json({ admin: publicAdmin(admin), recoveryCodes });
    },
  );

  router.post(
    "/totp/verify",
    validateBody(loginCodeSchema),
    async (req, res) => {
      const pending = readPendingAdmin(req, "totp_login");
      if (!pending)
        return res
          .status(401)
          .json({ error: "Authenticator session expired." });

      const admin = await repository.findById(pending.sub);
      if (!admin?.totp_enabled || !admin.totp_secret_encrypted) {
        return res
          .status(401)
          .json({ error: "Authenticator verification failed." });
      }

      const verified = req.validatedBody.code
        ? verifyTotpCode(
            decryptTotpSecret(admin.totp_secret_encrypted),
            req.validatedBody.code,
          )
        : await repository.consumeRecoveryCode(
            admin.id,
            hashRecoveryCode(req.validatedBody.recoveryCode),
          );
      if (!verified)
        return res
          .status(401)
          .json({ error: "Authenticator verification failed." });

      setSessionCookie(res, admin);
      clearPendingCookie(res);
      return res.json({ admin: publicAdmin(admin) });
    },
  );

  router.get("/me", requireAuth, async (req, res) => {
    const admin = await repository.findById(req.auth.id);
    if (!admin) {
      res.clearCookie(SESSION_COOKIE, authCookieOptions());
      return res.status(401).json({ error: "Authentication required." });
    }
    return res.json({ admin: publicAdmin(admin) });
  });

  router.post("/logout", (req, res) => {
    res.clearCookie(SESSION_COOKIE, authCookieOptions());
    clearPendingCookie(res);
    return res.status(200).json({ status: "ok" });
  });

  return router;
}

module.exports = { createAuthRouter, hashInviteToken };
