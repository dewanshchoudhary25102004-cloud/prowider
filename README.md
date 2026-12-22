# Prowider — Lead Generation & Automatic Distribution System

A full-stack Next.js (App Router), TypeScript, Prisma, and PostgreSQL application for collecting customer enquiries, automatically distributing each lead to three eligible providers under strict transactional concurrency controls, streaming live dashboard updates over Server-Sent Events (SSE), handling notification failure retries, and processing HMAC-signed payment webhooks.

---

## Live Demo & Repository

- **Live Demo URL:** https://prowider-app-production.up.railway.app
- **GitHub Repository:** https://github.com/dewanshchoudhary25102004-cloud/prowider
- **Admin Test Key (default in `.env.example`):** `prowider-admin-2026` *(override via `ADMIN_TEST_KEY` in production)*

---

## Tech Stack

- **Frontend:** Next.js 15 (React 19), TypeScript, Tailwind CSS
- **Backend:** Next.js App Router API Route Handlers (`/api/*`)
- **Database & ORM:** PostgreSQL + Prisma ORM (`@prisma/client`)
- **Real-Time Updates:** Server-Sent Events (`GET /api/dashboard/stream`) backed by PostgreSQL change watermarks
- **Testing:** Vitest (`tests/allocation.test.ts`) + protected `/test-tools` concurrency & webhook simulator

---

## Local Installation & Setup

### 1. Prerequisites
- Node.js 20+
- A running PostgreSQL database (local PostgreSQL, Neon, Supabase, or Docker)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and set your PostgreSQL connection string and secrets:
```bash
cp .env.example .env
```
```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/prowider?schema=public"
WEBHOOK_SECRET="prowider-webhook-secret-change-in-production"
ADMIN_TEST_KEY="prowider-admin-2026"
```

### 4. Apply Database Migrations & Seed Initial Data
```bash
npx prisma migrate deploy
npm run db:seed
```
> Note: The API layer also calls an idempotent `ensureSeeded()` helper on boot so Services 1–3 and Providers 1–8 are automatically present even on a fresh database.

### 5. Run Locally & Execute Tests
```bash
npm test          # Run unit tests (allocation rules, rotation fairness, HMAC, validation)
npm run dev       # Start development server at http://localhost:3000
```

---

## Deployment Guide (Railway + Managed PostgreSQL)

The live deployment runs on **Railway** (`prowider-app` + managed `Postgres` 18):

1. Provision a PostgreSQL service on Railway (`Postgres`).
2. Connect this GitHub repository (`dewanshchoudhary25102004-cloud/prowider`, branch `main`) to the Next.js app service.
3. Configure environment variables on the app service:
   - `DATABASE_URL=${{Postgres.DATABASE_URL}}`
   - `WEBHOOK_SECRET`
   - `ADMIN_TEST_KEY`
   - `NODE_ENV=production`
4. On build (`npm run build`), `prisma generate && next build` compiles the Next.js App Router app. On start (`npm start`), `prisma migrate deploy && tsx prisma/seed.ts && next start` applies PostgreSQL migrations (including `CHECK` and unique constraints), seeds Services 1–3 and Providers 1–8 idempotently, and serves the app with persistent SSE support.

---

## Pages & Features

| Route | Purpose |
| :--- | :--- |
| `/` | Overview and allocation rule matrix |
| `/request-service` | Public customer enquiry form (supports submitting with or without selecting a service) |
| `/dashboard` | Common testing dashboard for all 8 providers with search, service filter, pagination, subscription request, and automatic zero-refresh SSE updates |
| `/test-tools` | Admin-key protected control panel for 10/20 simultaneous lead bursts, simulated notification failures, payment webhook testing, quota toggles, and retries |

---

## API Documentation

### 1. `POST /api/leads`
Submits a customer enquiry, validates fields, enforces `(mobileNumber, serviceId)` uniqueness at PostgreSQL level, and atomically distributes the lead to 3 providers (or marks `PENDING_ALLOCATION` if no service was selected or mandatory/pool eligibility rules cannot be satisfied).
- **Body:** `{ customerName, mobileNumber, city, serviceType, description }`
- **Responses:**
  - `201 Created`: Lead saved (with `assignedProviders` if `ALLOCATED`, or `allocationReason` if `PENDING_ALLOCATION`)
  - `400 Bad Request`: Validation error
  - `409 Conflict`: Duplicate enquiry for the same mobile number & service

### 2. `GET /api/dashboard`
Returns summary counts, all 8 provider quotas, and paginated leads from PostgreSQL.
- **Query Params:** `search`, `serviceId` (`1|2|3`), `providerId` (`1..8`), `page`, `pageSize`

### 3. `GET /api/dashboard/stream`
Server-Sent Events (`text/event-stream`) endpoint emitting `dashboard-update` events whenever PostgreSQL lead, assignment, quota, notification, or payment state changes.

### 4. `POST /api/subscribe`
Initiates a subscription renewal for a provider by creating a `PENDING` `SubscriptionPayment` record (`orderReference`). **Does not activate subscription or reset quota.**
- **Body:** `{ providerId, amount? }`

### 5. `POST /api/webhook/payment-success`
Simulates a payment gateway callback.
- **Headers:** `x-webhook-signature` (HMAC-SHA256 hex digest of raw request body signed with `WEBHOOK_SECRET`)
- **Body:** `{ eventId, orderReference, status: "succeeded" | "failed", eventType? }`
- **Behavior:**
  - Rejects invalid signatures (`401`) and logs attempt in `PaymentEvent`.
  - Rejects duplicate `eventId` or already-finalized orders (`409`) without resetting quota again.
  - On `status: "failed"`, marks payment `FAILED` and leaves quota untouched.
  - On `status: "succeeded"`, marks payment `SUCCEEDED`, activates provider, and resets `leadsUsedInCycle = 0` (`remainingQuota = 10`).

### 6. `POST /api/notifications/retry` *(Admin Protected)*
Retries `FAILED` `NotificationLog` entries atomically (`WHERE id = ... AND status = 'FAILED'`) without modifying or duplicating `LeadAssignment` rows.

### 7. Protected Test Endpoints (`/api/test-tools/*`)
Require either an authenticated HttpOnly admin cookie (`POST /api/test-tools/auth`) or `x-admin-key` header matching `ADMIN_TEST_KEY`:
- `GET /api/test-tools/overview`
- `POST /api/test-tools/simulate-lead`
- `POST /api/test-tools/simulate-webhook`
- `POST /api/test-tools/provider-status`
- `POST /api/test-tools/retry-allocation`
- `POST /api/test-tools/reset`

---

## Architecture Explanations

### Database Design
Defined in [`prisma/schema.prisma`](prisma/schema.prisma) and [`prisma/migrations/0001_init/migration.sql`](prisma/migrations/0001_init/migration.sql):
- **`Service`:** Stores the 3 services, their `mandatoryProviderIds` (`Int[]`), `poolProviderIds` (`Int[]`), and persistent `rotationCursor` (`Int`) so allocation rules and rotation state survive restarts.
- **`Provider` & `ProviderService`:** Stores the 8 providers, `monthlyQuota` (`10`), `leadsUsedInCycle`, `totalLeadsReceived`, `isActive`, and `subscriptionStatus`, guarded by a PostgreSQL `CHECK ("leadsUsedInCycle" >= 0 AND "leadsUsedInCycle" <= "monthlyQuota")` constraint.
- **`Lead`:** Stores enquiries with `@@unique([mobileNumber, serviceId])` to block duplicate mobile+service submissions at the database engine level, and nullable `serviceId` so uncategorized enquiries can be saved cleanly as `PENDING_ALLOCATION`.
- **`LeadAssignment`:** Stores exact lead-to-provider deliveries with `@@unique([leadId, providerId])` so no provider can ever receive the same lead twice.
- **`NotificationLog`:** 1-to-1 (`@unique leadAssignmentId`) delivery tracker per assignment so retrying failed notifications never duplicates lead assignments.
- **`SubscriptionPayment` & `PaymentEvent`:** Tracks pending/succeeded/failed subscription orders and idempotent webhook audit events (`@unique eventId`).

### Lead Distribution & Concurrency Handling
Inside `createAndAllocateLead` (`src/lib/lead-allocator.ts`):
1. The transaction acquires a PostgreSQL transaction-scoped advisory lock (`SELECT pg_advisory_xact_lock(900100)`) before any row/foreign-key locks, eliminating `FOR KEY SHARE` vs `FOR UPDATE` deadlocks under concurrent bursts.
2. The `Lead` row is inserted inside the PostgreSQL transaction. Simultaneous identical `(mobileNumber, serviceId)` requests hit PostgreSQL's unique index (`P2002`) and return `409 Conflict`.
3. When a service is selected, the transaction locks `"Service"` (`SELECT ... FOR UPDATE`) and candidate `"Provider"` rows in **strict ascending ID order** (`ORDER BY "id" ASC FOR UPDATE`).
4. `selectProvidersForService` verifies every mandatory provider is active and below quota (`leadsUsedInCycle < monthlyQuota`). If any mandatory provider or rotation pool lacks capacity, zero assignments are created and the lead is saved as `PENDING_ALLOCATION` with the exact `allocationReason`.
5. Otherwise, 3 `LeadAssignment` rows, 3 `NotificationLog` rows, the 3 providers' `leadsUsedInCycle` / `totalLeadsReceived` increments, and the updated `Service.rotationCursor` all commit atomically in one transaction — guaranteeing zero partial allocations and zero quota overflows even under 20+ simultaneous requests.

### Webhook Security & Duplicate Event Prevention
1. **Frontend isolation:** `POST /api/subscribe` only creates a `PENDING` order; the UI never activates subscriptions directly.
2. **HMAC-SHA256 verification:** `POST /api/webhook/payment-success` reads the raw HTTP body and verifies `x-webhook-signature` against `WEBHOOK_SECRET` using `crypto.timingSafeEqual`.
3. **Double-layer idempotency:** Inside a DB transaction, `PaymentEvent` is inserted first with a unique index on `eventId` (blocking duplicate or concurrent replays of the same event), and `SubscriptionPayment` is locked `FOR UPDATE` to verify `status === 'PENDING'` (preventing a second webhook with a new `eventId` from resetting quota twice for the same order).
4. **Access control:** `/test-tools` and `/api/test-tools/*` are protected behind `ADMIN_TEST_KEY` so ordinary visitors cannot sign webhooks or manipulate provider subscriptions.
