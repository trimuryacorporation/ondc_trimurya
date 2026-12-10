# Trimurya Logistics

A lightweight monorepo for the Trimurya Logistics delivery platform prototype:

- `frontend/` — responsive React + Tailwind dashboard and interactive customer/rider app previews.
- `backend/` — Express REST API with MongoDB/Mongoose models for orders and riders.

## Requirements

- Node.js 20.19+
- MongoDB (local or hosted)

## Run locally

1. Install dependencies from the project root:

   ```sh
   npm install
   npm install --prefix frontend
   npm install --prefix backend
   ```

2. Configure MongoDB:

   ```sh
   copy backend\.env.example backend\.env
   ```

   Set `MONGODB_URI` in `backend\.env` to your MongoDB connection string. Admin and Rider credentials are stored in MongoDB as scrypt password hashes, not in `.env`.

3. Add demo orders and riders:

   ```sh
   npm run seed
   ```

4. Create or migrate Admin and Rider login credentials:

   ```sh
   npm run auth:migrate
   ```

   The command securely prompts for credentials in the terminal if not already present. To rotate both passwords later, run `npm run auth:reset`; restart the API afterward to revoke existing in-memory sessions.

5. Start the frontend and API:

   ```sh
   npm run dev
   ```

   Run all frontend pages from one server:

   - Admin: `http://localhost:5173/admin.html`
   - Shared Admin/Rider login: `http://localhost:5173/login.html`
   - Customer: `http://localhost:5173/customer.html`
   - Rider: `http://localhost:5173/rider.html`
   - Rider login: `http://localhost:5173/login.html`

   Or run each product on its own port:

   ```sh
   npm run dev:admin
   npm run dev:customer
   npm run dev:rider
   ```

   - Admin: `http://localhost:5173/admin.html`
   - Customer: `http://localhost:5174/customer.html`
   - Rider: `http://localhost:5175/rider.html`
   - Shared Admin/Rider login: `http://localhost:5175/login.html`
   - Rider login: `http://localhost:5175/login.html`

   The API listens on `http://localhost:5000`.

The Admin console requires a backend-authenticated admin session; opening the dashboard without one redirects to the login page. The Rider app likewise requires its configured mobile-number login and a matching Rider record. Both sessions use HttpOnly cookies, expire after eight hours, and are cleared on logout. The Admin console loads order, rider and dashboard data from the API and refreshes it periodically. Customer bookings are submitted to the orders API, and their status is refreshed from the server. The rider app loads rider/order records, exposes availability in the top bar, and saves availability and delivery-status changes through the API. Riders can enter a PAN number and choose UPI ID or bank account plus IFSC from Profile. Verification requests require explicit rider consent. PAN checks compare the rider profile name and entered date of birth; the date of birth is not saved. UPI verification uses a penny-drop flow that may send a small transaction; bank-account verification requests penniless validation. Bank names are looked up from IFSC codes. Private profile fields are available only through the authenticated rider's own-profile endpoint and are excluded from shared rider-list responses. Its demand map groups active orders by pickup area: high demand is 4+ orders, medium is 2–3, and low is 1. The map is schematic and does not use GPS coordinates. If the API is unreachable, customer pages use clearly marked demo data; those demo changes are session-only. Customer tracking remembers the latest booking in the current browser.

The Admin API page manages external API metadata and provider keys using HTTPS URLs; built-in application endpoints are intentionally not listed there. Google Maps Platform and Decentro Identity Verification are included as catalog entries. Admins may save API keys; keys are encrypted with AES-256-GCM and never returned to the browser after saving. The backend automatically creates a local encryption key in the ignored `backend/.private` folder, so no `.env` entry is needed. Keep that folder private and back up the key file; losing it makes stored provider keys unreadable. The API page links to ONDC gateway settings, which use an admin-only API (`GET/PUT /api/ondc/config`) for environment, subscriber ID, unique key ID, and HTTPS gateway/callback URLs. The ONDC admin page can generate fresh Ed25519/X25519 keys; private keys are encrypted at rest and only public keys are displayed. Its explicit pre-production subscription action sends a signed seller-app onboarding payload to the ONDC registry, serves the signed root `ondc-site-verification.html` file, and uses the public `/ondc/on_subscribe` challenge callback. Legal entity details are sent to ONDC for the request but are not stored by this app. The subscriber ID must already be whitelisted, and the callback host must match the subscriber ID; the request contains the fresh public keys to register. A registry ACK means the subscription request was acknowledged; it does not mean LOG10/LOG11 transaction flows or production access are ready. To configure Decentro, save a JSON credential bundle containing the required `client_id`, `client_secret`, `accounts_module_secret`, `core_banking_module_secret`, and `provider_secret` values. The environment defaults to `staging`; change it to `production` only with approved production credentials. Provider calls are made only from the rider verification actions after consent; never configure production credentials before reviewing provider pricing and terms. Decentro PAN_COMPARE validates against the rider name and date of birth and does not return the PAN holder's name. To use Google Maps, create a Google Cloud project, enable billing and the Maps JavaScript API, then restrict the key to the application's HTTP referrers and required APIs.

In the Admin console, the top-bar refresh reloads API data, Notifications lists active orders, and the profile menu opens account details, settings, help workflows, and logout. Sidebar links navigate to their matching views; the help center links to existing order, rider, and complaint views. Admin sessions are held in backend memory, so restarting the API signs out active admins.

The API accepts the Vite origins on ports 5173–5175 and the production Vercel origin `https://ondc-trimurya.vercel.app`. For other local or deployed frontends, set `CLIENT_ORIGIN` (or `FRONTEND_ORIGIN`) to a comma-separated origin list in the backend environment. Production builds use the same-origin `/api` route, which Vercel rewrites to `https://ondc-trimurya.onrender.com/api`; local builds use `http://localhost:5000/api` by default and may override it with `VITE_API_URL`. The rider screen uses `VITE_RIDER_CODE` when configured; otherwise it selects the first rider returned by the API.

This is still a prototype: GPS coordinates/live-location maps, payment processing, customer authentication, OTP verification, general account editing, support tickets, and production ONDC gateway/transaction integration are not implemented. ONDC pre-production onboarding can send a signed registry subscription request, but the app does not yet implement registry lookup verification or LOG10/LOG11 transaction callbacks. Pricing and Service areas summarize recorded order values and route text; Payments is an order-value ledger, not proof of collection; Settlements summarizes delivered-order gross values, not rider payouts. Complaints and Settings show connection/configuration status, but complaint records and editable workspace settings do not have backend models yet.

## API

- `GET /api/health` — API and database readiness.
- `POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout` — admin sign-in and session management.
- `POST /api/auth/rider/login`, `GET /api/auth/rider/session`, `POST /api/auth/rider/logout` — rider sign-in by configured mobile number and session management.
- `GET/PATCH /api/auth/rider/profile` — read/update the authenticated rider's private payout profile.
- `POST /api/verification/pan`, `/upi`, `/bank-account` — consent-gated identity and payout verification (rider session required).
- `GET /api/verification/ifsc/:ifsc` — look up the bank and branch for an IFSC (rider session required).
- `GET/PUT /api/ondc/config`, `POST /api/ondc/keys/generate`, `POST /api/ondc/subscribe` — secure ONDC configuration and explicitly triggered pre-production onboarding (admin session required).
- `GET /ondc-site-verification.html`, `POST /ondc/on_subscribe` — ONDC registry domain-verification and encryption-challenge callbacks.
- `GET /api/dashboard` — live order, rider and revenue metrics (requires an admin session).
- `GET /api/orders?status=&channel=&search=` — filtered delivery orders.
- `POST /api/orders` — create an order.
- `PATCH /api/orders/:orderId` — update an order status or rider.
- `GET /api/riders` — rider directory.
- `POST /api/riders` — register a rider.
- `PATCH /api/riders/:code` — update rider availability.

## Notes

The ONDC screens are an operational UI prototype. Production network participation requires authorised ONDC credentials, signing, registry/gateway discovery, protocol-compliant callbacks and environment-specific endpoints; those secrets are intentionally not included. The gateway configuration API stores supplied private keys encrypted, but does not validate them against a live gateway or implement ONDC protocol traffic. Deployments must keep `backend/.private` on persistent, access-controlled storage shared by every backend instance.
# ondc_trimurya
