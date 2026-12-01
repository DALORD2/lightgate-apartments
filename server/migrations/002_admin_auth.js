exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE admins (
      id UUID PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      totp_secret_encrypted TEXT,
      totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      recovery_codes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE admin_invitations (
      id UUID PRIMARY KEY,
      email TEXT NOT NULL,
      token_hash CHAR(64) NOT NULL UNIQUE,
      created_by UUID NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX admin_invitations_email_idx ON admin_invitations (email);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE admin_invitations;
    DROP TABLE admins;
  `);
};
