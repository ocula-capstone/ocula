# OCULA

PWA optical clinic management system for MRB Clinic (Pasay and Taguig branches). Monorepo: `frontend/` (React 19, TypeScript, Vite, Tailwind v4, shadcn/ui with Base UI, TanStack Query, React Router, zod + react-hook-form, vite-plugin-pwa) and `backend/` (NestJS, Prisma, Supabase Postgres). 

TanStack Query, React Router, zod, react-hook-form and vite-plugin-pwa are not installed yet; the structure below is the target.

## Commands (run in `frontend/`)

- `npm run dev` - dev server
- `npm run build` - `tsc -b && vite build` (includes type-check)
- `npm run lint` - ESLint (flat config in `eslint.config.js`)
- `npm run format` - Prettier over `src`
- `npm run preview` - serve the production build

- `npx vitest run` - tests (Vitest, MSW fake server via `src/test/fakeServer.ts`)

## Conventions

- Tailwind v4: no `tailwind.config`; theme tokens live in `src/index.css`.
- shadcn/ui uses Base UI (`base-nova` style), not Radix. Generated components go in `src/components/ui/`; `cn` helper in `src/lib/utils.ts`. Icons: `lucide-react`.
- Path alias `@/` -> `src/`, defined in both `vite.config.ts` and `tsconfig.app.json`; keep in sync.
- Strict TS: `verbatimModuleSyntax` (use `import type`), `erasableSyntaxOnly` (no enums/namespaces/parameter properties), `noUnusedLocals/Parameters`.
- Prettier: semicolons, single quotes, trailing commas, width 100.
- Never commit `.env` files.
- Env: `VITE_API_URL` is the backend address without `/api` (the testing build uses `https://ocula-mu.vercel.app`); unset means same origin. `VITE_USE_MOCKS=true` turns the MSW mocks on in dev.
- API calls go only through `src/api/client.ts`; use MSW mocks in `src/mocks` until the real endpoint exists.
- Auth: login with email or phone number (one field; phone is the unique ID); bearer tokens (access token in memory, refresh token rotated), not cookies. `mustChangePassword` is set only for temporary passwords issued by staff or admin and forces the change-password page until changed; self-registered users are never affected.

## Structure

**`docs/frontend-standard.md` is the standard for all of `frontend/src`:** folders, files, code, the checks before a change is done, and the whole-codebase check. Read it before writing or changing frontend code and hold every change to it, unasked.

## Roles and routes

Four roles only: admin, staff, optometrist, patient. Routes: `/admin/*`, `/staff/*`, `/doctor/*`, `/me/*` (patient), public `/`, `/services`, `/branches`, `/doctors`, `/about`, `/contact`, `/book`, `/login` (patients), `/clinic/login` (staff, optometrist, admin), `/register`, `/forgot-password`, `/reset-password`. Role guards live in `src/app/router.tsx`.

## Design

Clinical Vision: navy `#102B46`, blue `#2F4FD8` for every button (the main create button too), teal `#087E8B` (text `#077A86`), Vision Cyan `#39BFC5` on navy, gold `#B8860B`, page Soft Ice `#F3F7FA`, cards white, borders `#E5EDF3`. Font: Inter (headings and body). Full tokens, states and rules: `docs/design-system.md`.

## Git

Branches `feature/*` and `fix/*` go by PR into `develop`; flow is `develop` (testing) -> `main` (production). Never push to those two directly. Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`).

## Working rules (save usage)
- Keep replies short. Explain each file or command in 1-2 plain sentences before writing it.
- Do only the task asked. Open only the files the task names; do not scan the whole repo.
- Never edit `backend/`, `src/components/ui/`, or `.env` files from frontend work.
- Git: follow the ocula-git-flow skill. Check `git branch` before committing.
- Screens: follow the ocula-new-screen skill.
- **Checks:** before saying frontend work is done or committing it, run Part 4 of `docs/frontend-standard.md`; when asked to check the codebase or before merging, run Part 5.