const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const { rateLimit } = require("express-rate-limit");
const crypto = require("crypto");
const path = require("path");
const { notFound, errorHandler } = require("./middleware/errors");
const { authenticate } = require("./middleware/auth");
const { pool: defaultPool } = require("./config/db");
const { createAdminRepository } = require("./auth/admin-repository");
const { createBookingRepository } = require("./bookings/booking-repository");
const { createAuthRouter } = require("./routes/auth");
const { createAdminRouter } = require("./routes/admin");
const { createBookingRouter } = require("./routes/bookings");

function createApp({
  pool = defaultPool,
  repository,
  bookingRepository,
  clientBuildPath = path.resolve(__dirname, "../../client/dist"),
} = {}) {
  const app = express();
  const adminRepository = repository || createAdminRepository(pool);
  const bookings = bookingRepository || createBookingRepository(pool);

  app.disable("x-powered-by");
  if (process.env.NODE_ENV === "production") {
    app.set("trust proxy", 1);
  }

  app.use(helmet());

  app.use(
    "/api/auth",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 30,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      skip: (req) => req.method === "OPTIONS",
    }),
  );

  const strictAuthPaths = [
    "/api/auth/signup",
    "/api/auth/login",
    "/api/auth/totp/setup/verify",
    "/api/auth/totp/verify",
  ];
  strictAuthPaths.forEach((routePath) => {
    app.use(
      routePath,
      rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 5,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        skip: (req) => req.method === "OPTIONS",
      }),
    );
  });

  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 100,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      skip: (req) => req.method === "OPTIONS",
    }),
  );

  app.post(
    "/api/payments/webhook",
    express.raw({ type: "application/json" }),
    (req, res) => {
      const signature = req.header("x-payment-signature");
      if (!signature) {
        return res.status(400).json({ error: "Missing webhook signature" });
      }

      const expected = crypto
        .createHmac("sha256", process.env.PAYMENT_WEBHOOK_SECRET)
        .update(req.body)
        .digest("hex");

      if (
        signature.length !== expected.length ||
        !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
      ) {
        return res.status(401).json({ error: "Invalid webhook signature" });
      }

      return res.status(200).json({ received: true });
    },
  );

  app.use(express.json({ limit: "100kb" }));

  const allowedOrigins = new Set([process.env.FRONTEND_URL]);
  if (process.env.NODE_ENV !== "production") {
    allowedOrigins.add("http://localhost:5173");
    allowedOrigins.add("http://127.0.0.1:5173");
  }

  app.use(
    cors({
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
          return callback(null, true);
        }
        const error = new Error("Origin not allowed by CORS");
        error.status = 403;
        return callback(error);
      },
    }),
  );

  app.use(cookieParser());
  app.use("/api/bookings", createBookingRouter({ repository: bookings }));
  app.use("/api", authenticate);
  app.use("/api/auth", createAuthRouter({ repository: adminRepository }));
  app.use(
    "/api/admin",
    createAdminRouter({
      repository: adminRepository,
      bookingRepository: bookings,
    }),
  );

  app.get("/api/health", (req, res) => {
    res.status(200).json({ status: "ok" });
  });

  if (process.env.NODE_ENV === "production") {
    app.use(express.static(clientBuildPath, { index: false }));
    app.use((req, res, next) => {
      if (
        req.method !== "GET" ||
        req.path === "/api" ||
        req.path.startsWith("/api/")
      ) {
        return next();
      }

      return res.sendFile(path.join(clientBuildPath, "index.html"), (error) => {
        if (error) next(error);
      });
    });
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
