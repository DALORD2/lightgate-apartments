const crypto = require("crypto");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { z, validateBody } = require("../middleware/validation");
const { BOOKING_RETENTION_DAYS } = require("../bookings/booking-repository");

function getLagosDate() {
  const dateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const parts = Object.fromEntries(
    dateParts.map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
    );
  });

const bookingSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    phone: z
      .string()
      .trim()
      .min(7)
      .max(32)
      .regex(/^[+0-9][0-9().\s-]*$/),
    checkin: dateSchema,
    checkout: dateSchema,
    guests: z.coerce.number().int().min(1).max(8),
    note: z.string().trim().max(2000).optional().default(""),
  })
  .refine((booking) => booking.checkout > booking.checkin, {
    path: ["checkout"],
    message: "Check-out must be after check-in.",
  })
  .refine((booking) => booking.checkin >= getLagosDate(), {
    path: ["checkin"],
    message: "Check-in date cannot be in the past.",
  });

function createBookingRouter({ repository }) {
  const router = express.Router();

  router.post(
    "/",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 10,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      skip: (req) => req.method === "OPTIONS",
    }),
    validateBody(bookingSchema),
    async (req, res) => {
      const booking = req.validatedBody;
      const saved = await repository.createBooking({
        id: crypto.randomUUID(),
        guestName: booking.name,
        guestPhone: booking.phone,
        checkinDate: booking.checkin,
        checkoutDate: booking.checkout,
        guestCount: booking.guests,
        note: booking.note,
      });

      return res.status(201).json({
        id: saved.id,
        createdAt: saved.created_at,
        retentionDays: BOOKING_RETENTION_DAYS,
      });
    },
  );

  return router;
}

module.exports = { createBookingRouter };
