const BOOKING_RETENTION_DAYS = 90;

function createBookingRepository(pool) {
  return {
    async createBooking({
      id,
      guestName,
      guestPhone,
      checkinDate,
      checkoutDate,
      guestCount,
      note,
    }) {
      const result = await pool.query(
        `INSERT INTO bookings
          (id, guest_name, guest_phone, checkin_date, checkout_date, guest_count, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, created_at`,
        [
          id,
          guestName,
          guestPhone,
          checkinDate,
          checkoutDate,
          guestCount,
          note,
        ],
      );
      return result.rows[0];
    },

    async listRecent({ limit, offset }) {
      const result = await pool.query(
        `SELECT id, guest_name, guest_phone, checkin_date, checkout_date,
                guest_count, note, created_at, status, accepted_at,
                payment_amount, payment_instructions
         FROM bookings
         ORDER BY created_at DESC, id DESC
         LIMIT $1 OFFSET $2`,
        [limit + 1, offset],
      );
      return {
        bookings: result.rows.slice(0, limit),
        hasMore: result.rows.length > limit,
      };
    },

    async acceptBooking({ id, paymentAmount, paymentInstructions }) {
      const result = await pool.query(
        `UPDATE bookings
         SET status = 'accepted',
             accepted_at = NOW(),
             payment_amount = $2,
             payment_instructions = $3
         WHERE id = $1 AND status = 'pending'
         RETURNING id, status, accepted_at, payment_amount, payment_instructions`,
        [id, paymentAmount, paymentInstructions],
      );

      if (result.rows[0])
        return { status: "accepted", booking: result.rows[0] };

      const existing = await pool.query(
        "SELECT status FROM bookings WHERE id = $1",
        [id],
      );
      return existing.rowCount
        ? { status: "already_accepted" }
        : { status: "not_found" };
    },

    async deleteExpired() {
      const result = await pool.query(
        `DELETE FROM bookings
         WHERE created_at < NOW() - ($1::int * INTERVAL '1 day')`,
        [BOOKING_RETENTION_DAYS],
      );
      return result.rowCount;
    },
  };
}

module.exports = { createBookingRepository, BOOKING_RETENTION_DAYS };
