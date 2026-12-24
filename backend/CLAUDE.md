# OCULA backend

NestJS API for the OCULA optical clinic system (MRB Clinic, Pasay and Taguig branches). Renz owns `backend/`. Jp owns `frontend/`, so never edit it from backend work (if a frontend fix is truly needed, say so and let Renz tell Jp). Renz works on Windows with PowerShell, and sometimes from a tablet through Claude Code in the Claude app (cloud sessions). Explain each command or file in 1–2 plain sentences before running or writing it. Keep explanations simple and short.

Deadline: backend done by **Dec 17, 2026**.

## Stack

- Node 24.15+ (`.nvmrc` 24). NestJS 12 as **ES modules** (`"type": "module"`). **Relative imports end in `.js`**, even from `.ts` files.
- Prisma 7.10 with `@prisma/adapter-pg`, generator `prisma-client` (`moduleFormat esm`). Output goes to `src/generated/prisma`, which is gitignored and rebuilt by postinstall. Stay on 7.x; don't move to the 8.0 rc.
- Supabase Postgres (Tokyo, RLS on, no policies). `DATABASE_URL` is the transaction pooler (6543); `DIRECT_URL` is the session pooler (5432). **Local dev and staging share one database.**
- Validation uses class-validator and class-transformer through the global `ValidationPipe`. Swagger is at `/api/docs`.
- Auth: JWT HS256 access token (15 min, payload `{ sub, role, sid }`), rotated refresh tokens, Argon2id (`@node-rs/argon2`). Refresh reuse within 30 s of rotation (`REFRESH_REUSE_GRACE_MS`) gets a new pair in the same session; later reuse revokes the family. Rotation sets `replacedBy` atomically; kill revocations (logout, password change, reuse) never do, which is how the grace tells them apart.
- Mail: nodemailer with Gmail. It logs the email instead when `MAIL_*` is unset.
- Storage: Supabase Storage through `StorageService` (`src/storage`, plain `fetch`, no SDK), private bucket `STORAGE_BUCKET`. Files never pass through the API: issue a signed upload URL, then confirm the path and check it with `stat`. Views use short-lived signed URLs. Without `SUPABASE_URL`/`SUPABASE_SECRET_KEY` it answers 503 `storage_unavailable`.
- OCR: Gemini via `fetch` (`src/exams/ocr.service.ts`, `GEMINI_API_KEY`, `GEMINI_MODEL`). Default `gemini-3.5-flash-lite`, fallback `gemini-3.1-flash-lite`; JSON requested in the prompt with `responseMimeType: application/json` and **no responseSchema** (a schema made calls take 30–55 s). 25 s timeout, one retry on 503/429 (a timeout skips it), then fallback, then 503 `ocr_busy`. All calls end within a 50 s budget (`OCR_BUDGET_MS`) so the request stays under Vercel's 60 s.
- Hosting: Vercel project `ocula`, Root Directory `backend`, region hnd1. Production branch = `develop`, so **every merge into develop deploys**. Staging is `https://ocula-mu.vercel.app/api`. Vercel runs the app as one NestJS function (`@vercel/nestjs`, entry `src/main.ts`). **Don't add a `functions` key to `vercel.json`**: for NestJS, Vercel's build check rejects it (`unused_function`) and every deploy fails. Set Max Duration in the Vercel dashboard instead.
- Daily cron: `GET /api/cron/daily` at 21:00 Manila (no-shows, recalls, appointment reminders, staff recall summary, EOD saves for all branches).
- Don't add libraries, SaaS services or telemetry (for example the NestJS Observe setup in `AGENTS.md`) without asking Renz first.

## Commands (in `backend/`)

| Command | What it does |
|---|---|
| `npx prisma generate` | Rebuilds the Prisma client after schema changes |
| `npm test` | Unit tests (`src/**/*.spec.ts`) |
| `npm run test:e2e` | e2e tests (`test/*.e2e-spec.ts`) against the in-memory fake DB |
| `npm run lint` | oxlint (one known warning in `src/exams/visit-flow.ts`) |
| `npm run format` | Prettier. Run it if lint or CI complains about formatting |
| `npm run build` | `nest build` |
| `npm run db:deploy` | `prisma migrate deploy`: applies new migrations only, never asks to reset |
| `npm run db:seed` | Seeds branches and the single admin |

## Migrations

- **Write migrations by hand**: `prisma/migrations/<YYYYMMDDHHMMSS>_<name>/migration.sql`, matching the `schema.prisma` change. Don't use `prisma migrate dev` to create them.
- Migrations only **add**: new tables, nullable columns or columns with defaults, new enum values (`ALTER TYPE … ADD VALUE`, and don't use the new value in the same migration). The running code must keep working while deploy and migration happen. Never edit a migration that is already merged; fix with a new one.
- **Migrations are applied by GitHub Actions** (`.github/workflows/db-migrate.yml`): staging after a merge into `develop` (`STAGING_DIRECT_URL` repo secret), production after a merge into `main` (`PRODUCTION_DIRECT_URL` repo secret). Cloud sessions (Claude app) can't reach the database, so don't try to migrate there.
- On Renz's laptop, apply only with `npm run db:deploy`. If Prisma ever asks to **reset** the database or for a migration name, **stop and ask Renz**. Never run `prisma migrate reset` or `db push`.

## Conventions

- **Module layout:** `src/<feature>/<feature>.module.ts`, `.controller.ts`, `.service.ts`, `.dto.ts`. Register each new module in `src/app.module.ts`.
- **Auth:**
  - `JwtAuthGuard` is global, so use `@Public()` to open a route.
  - Use `@Roles('admin', 'staff', …)` with `RolesGuard`.
  - Get the current user with `@CurrentUser()` (`src/auth/decorators`).
- **Roles:** admin, staff, optometrist, patient. There is exactly one seeded admin.
- **Branches:**
  - Patients, eye exams and prescriptions are **shared across branches**. Everything else is per branch.
  - Per-branch data goes through `BranchAccessService`, which is global:
    - `branchFilter(user, branchId?)` for lists.
    - `assertAccess(user, branchId)` for writes; it throws 403 `branch_forbidden`.
    - Reading another branch's record returns 404.
    - Admin sees all branches.
- **Patients' own data:** use `/me/...` routes (role patient) that return only their records and **hide staff notes**.
- **Errors:**
  - Always `{ error: { code, message, fields? } }`, with snake_case codes like `slot_taken` or `invalid_status`. Validation is 422 `validation_failed` with `fields`.
  - `HttpExceptionFilter` maps Prisma P2002→409, P2025→404 and P2003→409.
  - Throw Nest exceptions with `{ code, message }`.
- **Lists:**
  - Return `{ items, total, page, pageSize }`, using `PageQueryDto` and `pageArgs` from `src/common/pagination.ts`.
  - Query with `Promise.all([findMany, count])`, not `$transaction`.
- **Swagger DTO gotchas:**
  - Optional fields with initializers need `type: Number` or `type: Boolean` in `@ApiPropertyOptional`.
  - Boolean query params use `@Transform(toBool)` only. `@Type(() => Boolean)` turns `"false"` into true.
- **Time:**
  - The clinic runs on Manila time (UTC+8). Schedules store wall-clock TIME values.
  - Query `date` params are Manila dates (`YYYY-MM-DD`). Timestamps are full ISO strings with an offset.
  - Use the helpers in `src/common/clinic-time.ts` (clinicDateOf, clinicDayRange, clinicInstant, addDays, addMonths, toDateColumn, fromDateColumn, …). Date helpers live only there.
- **Phones:** stored as `+639XXXXXXXXX`. Use `normalizePhone`, `@IsPhMobile()` and `phoneSearchDigits` (for search) from `src/common/phone.ts`. Phone is required and unique on every login account. Email is optional for patients.
- **Money:** compute in centavos with `cents()` / `pesos()`; paid = payments − refunds. EOD and revenue money is visible to admin, staff and optometrists (clinic decision Dec 10).
- **Audit:** log important changes with `AuditService` (`src/audit`), with actions like `patient.update` or `appointment.cancel`. Never log passwords, tokens or request bodies.
- **Decimals:** never return Prisma `Decimal` values. Refraction values and money go out as plain JSON numbers (or `null` when empty) through `decimalToNumber` in `src/common/decimal.ts`. Refraction ranges and steps live in `src/common/refraction.ts`.
- **Notifications:** patients via `NotificationsService.notify` (in-app + email when they have one); staff via `notifyStaff(branchId, …)` (in-app only, that branch's staff + admins). Notifying must never break the action that caused it.
- **Privacy:** consent version is `PRIVACY_NOTICE_VERSION` in `src/common/privacy.ts`.

## Tests

- Jest runs in ESM mode (`--experimental-vm-modules`). `moduleNameMapper` strips `.js`, and setupFiles loads `reflect-metadata`. The e2e `testTimeout` is 30000.
- e2e tests use `test/fake-prisma.ts`, an in-memory DB:
  - When a feature uses a new model, field or query operator, **add it to the fake** (including defaults for new columns).
  - Return copies, not stored objects. Dates compare by `getTime()`.
  - Use `assignDefined` so undefined DTO fields don't overwrite values.
- `test/test-app.ts` provides two helpers: `createTestApp(db, sentMail, storage?)` and `bearer(app, identifier, password)`. `test/fake-storage.ts` is the in-memory Storage; its `upload(path)` stands in for the app's PUT to a signed URL.
- Test sign-ups must send `privacyConsent: true`.
- Each feature gets its own `test/<feature>.e2e-spec.ts` that covers the happy path, role checks (403), branch guard (404 / 403), validation (422) and each error code.
- Before saying a task is done: `npx prisma generate`, `npm test`, `npm run test:e2e`, `npm run lint`, `npm run build` must all pass. Report the test counts (last: **69 unit, 245 e2e**).

## Security rules (always)

- Never commit `.env`. Check `git status` before every commit.
- Never ask Renz to paste passwords, tokens, keys, database URLs or signed URLs into the chat. Ask for status codes or error messages instead.
- Don't run `npm audit fix --force`. Don't approve install scripts for `@scarf/scarf` or `@parcel/watcher`.
- Never print or log password hashes, tokens or full request bodies.
- The demo seed is for staging only (`npm run db:seed:demo -- --confirm-staging`), never production.

## Git

Follow the `ocula-git-flow` skill:
- Work on `feature/*`, `fix/*` or `chore/*` branches from `develop`, merged by PR into `develop`. Never push to `develop` or `main` directly.
- Use Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `ci:`, `test:`).
- Keep `docs/api/backend-api.md` in step with every new or changed endpoint.

## When finishing a task

End with a short summary Renz can paste to his planning chat:
- branch and PR link,
- files changed,
- test counts,
- migrations (name; they apply by GitHub Action after merge),
- new endpoints and error codes,
- anything left unfinished or changed from the plan.

Also draft a short, plain update for Jp (what's new for the frontend, fields and error codes).

## Status (update when a module merges)

- **Done (through Dec 24, 2026):** CI, staging, schema, errors and logging, auth (+ sign-up rate limit, privacy consent, 30 s refresh-token reuse grace), admin users/branches/settings/audit, phone login, patients (+ list stats, multi-status filter, history `GET /patients/:id/history`, consent `POST /patients/:id/consent`), schedules, slots, appointments (visit flow, 2-visit online cap, cancelledBy, To call marks), two-branch doctors (`/schedule-changes`, travel time), branch guard, eye exams and prescriptions, exam photos, OCR `POST /exams/:id/ocr`, products (+ `shades` category) and inventory, orders/payments/job orders, billing pack (refunds, salary_deduction, discountType, lensOptions, `?paid=`), CRM (recalls, reminders, notifications), staff notifications (`online_booking`, `low_stock`, `recalls_due`), EOD report (+ check), revenue report `GET /reports/revenue`, public `/catalog/optometrists`, company field work (companies list + merge, `/catalog/companies`, `/field-work/queue`, `/field-work/check-in`, `/register/company` sign-up), Jp's requests (lenses unstocked like services, staff add/edit products without `cost`, frame ↔ shades category switch, typed order lines `{ description, unitPrice, quantity }`, `/job-orders?releasedFrom&sort=releasedAt`, OCR 50 s budget, "Frame repair" demo service), nightly `/api/cron/daily`, corrections to final exams and prescriptions (`PATCH /exams/:id`, `PATCH /prescriptions/:id`; optometrist + admin, logged with before/after in the same transaction), deleting a draft exam returns the visit to checked_in, `POST /appointments/:id/undo-no-show` (admin), `patient.view` audit entry on history reads, security headers, staging demo data.
- **API overview for the frontend:** `docs/api/backend-api.md`.
- **Next (in order):**
  1. **Frame recommendation + saving the frames a patient picks** (due Dec 16, needed for the defense). Waiting on Jp's idea; default: rules-based from our products (frame details: model, color, size, material, shape).
  2. **Production setup:** second Supabase project + separate Vercel backend + env vars, migrations, seed the admin, backups.
- **Renz to do:** set Max Duration to 60 s in the Vercel dashboard (project `ocula` → Settings → Functions); it can't go in `vercel.json` for NestJS.
- **Waiting on others:** OCR wording for the auto-refractor slip (Potec PRK-5000, need a photo); lens option prices (clinic).
- **Later (after Dec 17):** Google sign-in, recovery-code password reset, product photos, SMS.
