function notFound(req, res) {
  res.status(404).json({ error: "Not found" });
}

function errorHandler(err, req, res, next) {
  console.error(err);

  if (res.headersSent) {
    return next(err);
  }

  if (process.env.NODE_ENV === "production") {
    return res.status(err.status || 500).json({ error: "Internal server error" });
  }

  return res.status(err.status || 500).json({
    error: err.message || "Internal server error",
  });
}

module.exports = { notFound, errorHandler };
