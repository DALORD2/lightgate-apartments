# Monorepo

This repository contains a React/Vite/Tailwind client and a Node.js/Express server.

## Install

```powershell
npm install
```

## Configure

1. Copy `.env.example` to `.env`.
2. Copy `client/.env.example` to `client/.env`.
3. Fill every placeholder in `.env` before starting the server.
4. Never commit `.env` files or server-only secrets.

Server-only variables must never be referenced by the client. Only `VITE_` variables are exposed by Vite.

## Run locally

```powershell
npm run dev
```

- Client: http://localhost:5173
- Server: http://localhost:3000
- Health: http://localhost:3000/api/health

## Database migrations

The migration setup uses `node-pg-migrate`. The initial migration is intentionally empty.

```powershell
npm run migrate --workspace=server
npm run migrate:down --workspace=server
npm run seed --workspace=server
```

## Admin access

After configuring `.env`, apply the admin schema and create the first admin interactively:

```powershell
npm run migrate --workspace=server
npm run admin:create --workspace=server
```

The bootstrap command is one-time and masks password entry. Open http://localhost:5173/admin/login
to sign in and enroll an authenticator app. Additional admins must be invited from the signed-in
admin page; each invite is single-use and expires after 24 hours. Admin signup requires a 12-character
password and authenticator enrollment. Save the one-time recovery codes shown after setup.

Website booking requests are saved to PostgreSQL before the guest is offered the WhatsApp follow-up
link. Admins can view requests from the dashboard. Booking details are automatically deleted after
90 days; messages sent directly through WhatsApp are not added to the dashboard. Admins can accept a
request by entering the amount and payment instructions; this records acceptance and prepares a
personalized WhatsApp payment message addressed to the guest. The admin reviews and sends that
message from WhatsApp; no payment is processed by the portal.

## Quality

```powershell
npm test
npm run lint
npm run format
npm run build
```

## Deploy for free with Render and Neon

The Render web service builds the Vite client and serves it from Express, keeping the website and
API on one HTTPS origin. Neon hosts PostgreSQL. This avoids cross-site admin-cookie issues without
requiring a custom domain.

1. Push the project to a GitHub repository and create a Neon PostgreSQL project. Copy its pooled
   connection string; keep it private.
2. In Render, create a Blueprint from the repository. Render reads `render.yaml` and creates the
   web service. Supply the requested environment values in Render's dashboard; never add them to
   this repository.
3. Set `DATABASE_URL` to the Neon connection string. Set `FRONTEND_URL` and `BACKEND_URL` to the
   same origin shown in the Render service dashboard (for example,
   `https://lightgate-apartments.onrender.com`). Keep `NODE_ENV=production`.
4. The Render service applies pending database migrations before each startup. To create the first
   admin, configure the same production variables in your ignored local `.env`, including the Neon
   `DATABASE_URL`, then run:

   ```powershell
   npm run admin:create --workspace=server
   ```

   The admin bootstrap prompts for the first admin account. After creating it, sign in at
   `https://<your-render-service>/admin/login` and enroll an authenticator.

5. Leave `VITE_API_URL` unset in production. The client then calls `/api` on the same origin.
   The local `client/.env` can keep `VITE_API_URL=http://localhost:3000` for development.

`render.yaml` uses Render's free web-service plan. Free services can sleep when idle and take longer
to respond on the first request after waking. Neon free-plan quotas and availability can change;
check the provider's current limits before relying on it for live bookings. Keep database credentials
and signing/encryption keys in Render's environment settings and in local ignored `.env` files only.

Configure the hosting provider to send:

- `Content-Security-Policy`: restrict scripts, styles, images, connections, and frames to trusted origins.
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
