const { z } = require("zod");

function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        error: "Invalid input",
        issues: result.error.issues,
      });
    }
    req.validatedBody = result.data;
    next();
  };
}

module.exports = { validateBody, z };
