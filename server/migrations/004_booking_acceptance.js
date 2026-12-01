exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE bookings
      ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted')),
      ADD COLUMN accepted_at TIMESTAMPTZ,
      ADD COLUMN payment_amount NUMERIC(11, 2),
      ADD COLUMN payment_instructions TEXT,
      ADD CONSTRAINT bookings_acceptance_details_check CHECK (
        (status = 'pending'
          AND accepted_at IS NULL
          AND payment_amount IS NULL
          AND payment_instructions IS NULL)
        OR
        (status = 'accepted'
          AND accepted_at IS NOT NULL
          AND payment_amount > 0
          AND payment_instructions IS NOT NULL)
      );
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    ALTER TABLE bookings
      DROP CONSTRAINT bookings_acceptance_details_check,
      DROP COLUMN payment_instructions,
      DROP COLUMN payment_amount,
      DROP COLUMN accepted_at,
      DROP COLUMN status;
  `);
};
