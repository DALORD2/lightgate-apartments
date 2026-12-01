const crypto = require("crypto");
const request = require("supertest");
const speakeasy = require("speakeasy");
const { createApp } = require("../src/app");
const { hashInviteToken } = require("../src/routes/auth");

function createMemoryRepository() {
  const admins = new Map();
  const invitations = new Map();

  return {
    admins,
    invitations,
    seedInvitation(token, email) {
      invitations.set(hashInviteToken(token), {
        email,
        used: false,
        expiresAt: Date.now() + 60 * 60 * 1000,
      });
    },
    async findByEmail(email) {
      return (
        [...admins.values()].find((admin) => admin.email === email) || null
      );
    },
    async findById(id) {
      return admins.get(id) || null;
    },
    async registerWithInvite({ id, email, passwordHash, tokenHash }) {
      const invitation = invitations.get(tokenHash);
      if (
        !invitation ||
        invitation.email !== email ||
        invitation.used ||
        invitation.expiresAt <= Date.now()
      ) {
        return { status: "invalid_invite" };
      }
      if (await this.findByEmail(email)) return { status: "existing_admin" };

      const admin = {
        id,
        email,
        password_hash: passwordHash,
        totp_enabled: false,
        totp_secret_encrypted: null,
        recovery_codes: [],
      };
      admins.set(id, admin);
      invitation.used = true;
      return { status: "created", admin };
    },
    async createInvitation({ id, email, tokenHash, createdBy, expiresAt }) {
      invitations.set(tokenHash, {
        id,
        email,
        createdBy,
        used: false,
        expiresAt: expiresAt.getTime(),
      });
      return { id, email, expires_at: expiresAt };
    },
    async saveTotpSecret(id, encryptedSecret) {
      const admin = admins.get(id);
      if (!admin || admin.totp_enabled) return false;
      admin.totp_secret_encrypted = encryptedSecret;
      return true;
    },
    async enableTotp(id, recoveryCodeHashes) {
      const admin = admins.get(id);
      if (!admin || admin.totp_enabled || !admin.totp_secret_encrypted)
        return false;
      admin.totp_enabled = true;
      admin.recovery_codes = recoveryCodeHashes;
      return true;
    },
    async consumeRecoveryCode(id, recoveryCodeHash) {
      const admin = admins.get(id);
      if (!admin) return false;
      const index = admin.recovery_codes.indexOf(recoveryCodeHash);
      if (index < 0) return false;
      admin.recovery_codes.splice(index, 1);
      return true;
    },
  };
}

describe("admin authentication", () => {
  beforeEach(() => {
    process.env.NODE_ENV = "test";
    process.env.FRONTEND_URL = "http://localhost:5173";
    process.env.JWT_SECRET = "test-jwt-secret-that-is-long-enough";
    process.env.JWT_EXPIRES_IN = "15m";
    process.env.TOTP_ENCRYPTION_KEY = "a".repeat(64);
  });

  it("only allows signup with a matching invitation and completes MFA before login", async () => {
    const repository = createMemoryRepository();
    const app = createApp({ repository });
    const owner = request.agent(app);
    const email = "owner@example.com";
    const password = "LightgateAdmin#2026";
    const inviteToken = crypto.randomBytes(32).toString("base64url");
    repository.seedInvitation(inviteToken, email);

    const unauthorizedInvite = await request(app)
      .post("/api/admin/invitations")
      .send({ email: "manager@example.com" });
    expect(unauthorizedInvite.status).toBe(401);

    const signup = await owner.post("/api/auth/signup").send({
      email,
      password,
      inviteToken,
    });
    expect(signup.status).toBe(201);
    expect(signup.body.next).toBe("authenticator_setup");
    expect(signup.headers["set-cookie"].join("; ")).toMatch(/HttpOnly/i);

    const setup = await owner.get("/api/auth/totp/setup");
    expect(setup.status).toBe(200);
    expect(setup.body.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);

    const setupCode = speakeasy.totp({
      secret: setup.body.secret,
      encoding: "base32",
    });
    const enabled = await owner
      .post("/api/auth/totp/setup/verify")
      .send({ code: setupCode });
    expect(enabled.status).toBe(200);
    expect(enabled.body.recoveryCodes).toHaveLength(8);

    const session = await owner.get("/api/auth/me");
    expect(session.status).toBe(200);
    expect(session.body.admin.email).toBe(email);

    const invitation = await owner
      .post("/api/admin/invitations")
      .send({ email: "manager@example.com" });
    expect(invitation.status).toBe(201);
    const nextInviteToken = new URL(invitation.body.inviteUrl).searchParams.get(
      "invite",
    );
    expect(nextInviteToken).toBeTruthy();

    const invitedAdmin = await request
      .agent(app)
      .post("/api/auth/signup")
      .send({
        email: "manager@example.com",
        password: "AnotherAdmin#2026",
        inviteToken: nextInviteToken,
      });
    expect(invitedAdmin.status).toBe(201);

    await owner.post("/api/auth/logout");
    const login = await owner.post("/api/auth/login").send({ email, password });
    expect(login.status).toBe(200);
    expect(login.body.next).toBe("authenticator_code");

    const loginCode = speakeasy.totp({
      secret: setup.body.secret,
      encoding: "base32",
    });
    const authenticated = await owner
      .post("/api/auth/totp/verify")
      .send({ code: loginCode });
    expect(authenticated.status).toBe(200);
    expect(authenticated.body.admin.email).toBe(email);

    await owner.post("/api/auth/logout");
    const recoveryLogin = await owner
      .post("/api/auth/login")
      .send({ email, password });
    expect(recoveryLogin.status).toBe(200);
    expect(recoveryLogin.body.next).toBe("authenticator_code");
    const recoveryCode = enabled.body.recoveryCodes[0];
    const recovered = await owner
      .post("/api/auth/totp/verify")
      .send({ recoveryCode });
    expect(recovered.status).toBe(200);

    await owner.post("/api/auth/logout");
    await owner.post("/api/auth/login").send({ email, password });
    const replayed = await owner
      .post("/api/auth/totp/verify")
      .send({ recoveryCode });
    expect(replayed.status).toBe(401);
  }, 15000);

  it("rejects signup without a valid invite", async () => {
    const response = await request(
      createApp({ repository: createMemoryRepository() }),
    )
      .post("/api/auth/signup")
      .send({
        email: "owner@example.com",
        password: "LightgateAdmin#2026",
        inviteToken: crypto.randomBytes(32).toString("base64url"),
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/invitation/i);
  });
});
