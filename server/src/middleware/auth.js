const jwt = require("jsonwebtoken");
const { verifyToken } = require("../auth/tokens");

const SESSION_COOKIE = "lightgate_admin_session";

function authenticate(req, res, next) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return next();

  try {
    const payload = verifyToken(token);
    if (payload.purpose === "session" && typeof payload.sub === "string") {
      req.auth = { id: payload.sub, roles: payload.roles || [] };
    }
  } catch (error) {
    if (!(error instanceof jwt.JsonWebTokenError)) return next(error);
  }

  next();
}

function requireAuth(req, res, next) {
  if (!req.auth) {
    return res.status(401).json({ error: "Authentication required" });
  }
  next();
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.auth?.roles?.includes(role)) {
      return res.status(403).json({ error: "Forbidden" });
    }
    next();
  };
}

module.exports = { authenticate, requireAuth, requireRole, SESSION_COOKIE };
