exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE bookings (
      id UUID PRIMARY KEY,
      guest_name TEXT NOT NULL CHECK (length(btrim(guest_name)) BETWEEN 1 AND 120),
      guest_phone TEXT NOT NULL CHECK (length(btrim(guest_phone)) BETWEEN 7 AND 32),
      checkin_date DATE NOT NULL,
      checkout_date DATE NOT NULL CHECK (checkout_date > checkin_date),
      guest_count SMALLINT NOT NULL CHECK (guest_count BETWEEN 1 AND 8),
      note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX bookings_created_at_idx ON bookings (created_at DESC, id DESC);
  `);
};

exports.down = (pgm) => {
  pgm.sql("DROP TABLE bookings;");
};
