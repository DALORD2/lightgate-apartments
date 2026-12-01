function createAdminRepository(pool) {
  async function withTransaction(operation) {
    const client = await pool.connect();
    let transactionOpen = false;

    try {
      await client.query("BEGIN");
      transactionOpen = true;
      const result = await operation(client);
      await client.query("COMMIT");
      transactionOpen = false;
      return result;
    } catch (error) {
      if (transactionOpen) await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  return {
    async findByEmail(email) {
      const result = await pool.query(
        `SELECT id, email, password_hash, totp_enabled, totp_secret_encrypted, recovery_codes
         FROM admins WHERE email = $1`,
        [email],
      );
      return result.rows[0] || null;
    },

    async findById(id) {
      const result = await pool.query(
        `SELECT id, email, password_hash, totp_enabled, totp_secret_encrypted, recovery_codes
         FROM admins WHERE id = $1`,
        [id],
      );
      return result.rows[0] || null;
    },

    registerWithInvite({ id, email, passwordHash, tokenHash }) {
      return withTransaction(async (client) => {
        const inviteResult = await client.query(
          `SELECT id FROM admin_invitations
           WHERE token_hash = $1 AND email = $2 AND used_at IS NULL AND expires_at > NOW()
           FOR UPDATE`,
          [tokenHash, email],
        );
        if (!inviteResult.rows[0]) return { status: "invalid_invite" };

        const existingResult = await client.query(
          "SELECT id FROM admins WHERE email = $1",
          [email],
        );
        if (existingResult.rows[0]) return { status: "existing_admin" };

        const adminResult = await client.query(
          `INSERT INTO admins (id, email, password_hash)
           VALUES ($1, $2, $3)
           RETURNING id, email, password_hash, totp_enabled, totp_secret_encrypted, recovery_codes`,
          [id, email, passwordHash],
        );
        await client.query(
          "UPDATE admin_invitations SET used_at = NOW() WHERE id = $1",
          [inviteResult.rows[0].id],
        );
        return { status: "created", admin: adminResult.rows[0] };
      });
    },

    async createInvitation({ id, email, tokenHash, createdBy, expiresAt }) {
      const result = await pool.query(
        `INSERT INTO admin_invitations (id, email, token_hash, created_by, expires_at)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, email, expires_at`,
        [id, email, tokenHash, createdBy, expiresAt],
      );
      return result.rows[0];
    },

    async saveTotpSecret(id, encryptedSecret) {
      const result = await pool.query(
        `UPDATE admins SET totp_secret_encrypted = $1
         WHERE id = $2 AND totp_enabled = FALSE
         RETURNING id`,
        [encryptedSecret, id],
      );
      return result.rowCount === 1;
    },

    async enableTotp(id, recoveryCodeHashes) {
      const result = await pool.query(
        `UPDATE admins
         SET totp_enabled = TRUE, recovery_codes = $2
         WHERE id = $1 AND totp_enabled = FALSE AND totp_secret_encrypted IS NOT NULL
         RETURNING id`,
        [id, recoveryCodeHashes],
      );
      return result.rowCount === 1;
    },

    async consumeRecoveryCode(id, recoveryCodeHash) {
      const result = await pool.query(
        `UPDATE admins
         SET recovery_codes = array_remove(recovery_codes, $2)
         WHERE id = $1 AND $2 = ANY(recovery_codes)
         RETURNING id`,
        [id, recoveryCodeHash],
      );
      return result.rowCount === 1;
    },

    createFirstAdmin({ id, email, passwordHash }) {
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock($1)", [1280192852]);
        const countResult = await client.query(
          "SELECT COUNT(*)::integer AS count FROM admins",
        );
        if (countResult.rows[0].count > 0) return false;

        await client.query(
          "INSERT INTO admins (id, email, password_hash) VALUES ($1, $2, $3)",
          [id, email, passwordHash],
        );
        return true;
      });
    },
  };
}

module.exports = { createAdminRepository };
