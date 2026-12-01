const crypto = require("crypto");
const express = require("express");
const { z, validateBody } = require("../middleware/validation");
const { requireAuth, requireRole } = require("../middleware/auth");
const { hashInviteToken } = require("./auth");

const invitationSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((email) => email.toLowerCase()),
});

const acceptBookingSchema = z.object({
  paymentAmount: z
    .string()
    .regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/)
    .refine((amount) => Number(amount) > 0),
  paymentInstructions: z.string().trim().min(3).max(1000),
});

function createAdminRouter({ repository, bookingRepository }) {
  const router = express.Router();

  router.get(
    "/bookings",
    requireAuth,
    requireRole("admin"),
    async (req, res) => {
      const queryResult = z
        .object({
          limit: z.coerce.number().int().min(1).max(50).default(50),
          offset: z.coerce.number().int().min(0).max(100000).default(0),
        })
        .safeParse(req.query);

      if (!queryResult.success) {
        return res.status(400).json({ error: "Invalid booking list query." });
      }

      const result = await bookingRepository.listRecent(queryResult.data);
      return res.json(result);
    },
  );

  router.patch(
    "/bookings/:bookingId/accept",
    requireAuth,
    requireRole("admin"),
    validateBody(acceptBookingSchema),
    async (req, res) => {
      const idResult = z.string().uuid().safeParse(req.params.bookingId);
      if (!idResult.success) {
        return res.status(400).json({ error: "Invalid booking request ID." });
      }

      const result = await bookingRepository.acceptBooking({
        id: idResult.data,
        paymentAmount: req.validatedBody.paymentAmount,
        paymentInstructions: req.validatedBody.paymentInstructions,
      });
      if (result.status === "not_found") {
        return res.status(404).json({ error: "Booking request not found." });
      }
      if (result.status === "already_accepted") {
        return res
          .status(409)
          .json({ error: "This booking request has already been accepted." });
      }
      return res.json({ booking: result.booking });
    },
  );

  router.post(
    "/invitations",
    requireAuth,
    requireRole("admin"),
    validateBody(invitationSchema),
    async (req, res) => {
      const { email } = req.validatedBody;
      if (await repository.findByEmail(email)) {
        return res
          .status(409)
          .json({ error: "An admin account already exists for this email." });
      }

      const token = crypto.randomBytes(32).toString("base64url");
      const invitation = await repository.createInvitation({
        id: crypto.randomUUID(),
        email,
        tokenHash: hashInviteToken(token),
        createdBy: req.auth.id,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });

      const inviteUrl = new URL("/admin/signup", process.env.FRONTEND_URL);
      inviteUrl.searchParams.set("invite", token);
      return res.status(201).json({
        inviteUrl: inviteUrl.toString(),
        expiresAt: invitation.expires_at,
      });
    },
  );

  return router;
}

module.exports = { createAdminRouter };
