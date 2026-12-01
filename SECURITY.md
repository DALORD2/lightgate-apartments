# Security

## Measures

- Helmet adds secure HTTP headers and `X-Powered-By` is disabled.
- CORS allows only `FRONTEND_URL` and, outside production,
  `http://localhost:5173` and `http://127.0.0.1:5173`.
- JSON requests are limited to 100 KB.
- Password, signup, and authenticator verification attempts are limited to 5 per 15 minutes per IP;
  auth endpoints also have a general limit, and public booking submissions are limited to 10 per
  15 minutes per IP.
- Zod provides shared request-validation middleware.
- Admin passwords use bcrypt; authenticated sessions use HTTP-only, Secure-in-production,
  SameSite=Strict cookies.
- Admin enrollment is invite-only. The first admin is created with the one-time CLI bootstrap;
  invitations are single-use, expire after 24 hours, and are stored as hashes.
- Admins must enroll TOTP MFA. Authenticator secrets are encrypted with `TOTP_ENCRYPTION_KEY`;
  recovery codes are shown once and stored as hashes. Keep the encryption key backed up and stable;
  rotating it requires admins to re-enroll their authenticator.
- Booking requests are visible only to authenticated admins and are automatically deleted after
  90 days.
- Accepting a booking and saving its payment instructions requires an authenticated admin session;
  the portal prepares a WhatsApp draft but does not process payments.
- `requireAuth` and `requireRole(role)` protect admin routes.
- PostgreSQL SSL is enabled in production.
- One proxy hop is trusted in production. Configure the deployment so requests reach the app through
  exactly one trusted proxy; change this setting if the deployment topology differs.
- Payment webhooks bypass CORS and verify an HMAC signature.
- Centralized errors avoid exposing stack traces or database errors in production and log server-side.
- Secrets are excluded from Git.

## Reporting

Report suspected vulnerabilities privately to the project maintainer. Include reproduction steps and avoid publicly disclosing unpatched vulnerabilities.
