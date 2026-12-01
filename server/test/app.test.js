const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const request = require("supertest");
const { createApp } = require("../src/app");

beforeAll(() => {
  process.env.NODE_ENV = "development";
  process.env.FRONTEND_URL = "http://localhost:5173";
  process.env.PAYMENT_WEBHOOK_SECRET = "test-webhook-secret";
});

describe("API", () => {
  it("returns health status", async () => {
    const response = await request(createApp()).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("allows an allowed origin", async () => {
    const response = await request(createApp())
      .get("/api/health")
      .set("Origin", "http://localhost:5173");
    expect(response.status).toBe(200);
  });

  it("allows the loopback Vite origin during development", async () => {
    const response = await request(createApp())
      .get("/api/health")
      .set("Origin", "http://127.0.0.1:5173");
    expect(response.status).toBe(200);
  });

  it("allows auth preflight requests from the loopback Vite origin", async () => {
    const response = await request(createApp())
      .options("/api/auth/login")
      .set("Origin", "http://127.0.0.1:5173")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type");
    expect(response.status).toBe(204);
  });

  it("blocks a disallowed origin", async () => {
    const response = await request(createApp())
      .get("/api/health")
      .set("Origin", "https://untrusted.example");
    expect(response.status).toBe(403);
  });

  it("serves the client app for browser routes in production without masking API 404s", async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    const clientBuildPath = await fs.mkdtemp(
      path.join(os.tmpdir(), "lightgate-client-build-"),
    );
    await fs.writeFile(
      path.join(clientBuildPath, "index.html"),
      "<!doctype html><title>Lightgate</title>",
    );
    process.env.NODE_ENV = "production";

    try {
      const app = createApp({
        repository: {},
        bookingRepository: {},
        clientBuildPath,
      });
      const adminPage = await request(app).get("/admin/login");
      expect(adminPage.status).toBe(200);
      expect(adminPage.text).toContain("<title>Lightgate</title>");

      const missingApi = await request(app).get("/api/missing");
      expect(missingApi.status).toBe(404);
      expect(missingApi.body).toEqual({ error: "Not found" });
    } finally {
      process.env.NODE_ENV = previousNodeEnv;
      await fs.rm(clientBuildPath, { recursive: true, force: true });
    }
  });
});
