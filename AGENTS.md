# Repository Guidelines

## Structure
React frontend (TypeScript) + Express backend (CommonJS). Frontend in `src/`, backend in `server/`. Worksheet pages in `src/components/worksheet/`, course data in `src/data/`, static media in `public/`. Backend runtime data in `server/data/` (users, visits, courses, notifications, admin).

## Commands
- `npm run install:all` — install root + backend deps
- `npm run dev:full` — start frontend (port 3000) + backend (port 5000) via concurrently
- `npm start` / `npm run server` — start one side only
- `npm run build` — production build
- `npm run server:setup` — create admin credentials (default: admin/admin123)
- `npm run data:export` / `npm run data:import` — write/restore SQL seeds in `server/data/seeds/` (gitignored)
- Admin → **Backup & restore** — download a portable JSON backup and restore it after a re-clone
- `cd server && npm run migrate` — one-off user migration
- `npm test -- --watchAll=false` — CI-style test run

## Style
- 2-space indent, semicolons, single quotes
- `PascalCase` for component files, `camelCase` for helpers
- CSS adjacent to component; linting via `react-scripts` ESLint; no Prettier

## Testing
- React Testing Library + Jest via `npm test`; tests co-located as `*.test.tsx` (`*.test.ts` for non-JSX modules)
- Backend suite: `npm run test:server` (Jest over `server/__tests__/`) — run it for any change under `server/`
- Coverage is minimal; add tests for new flows

## Commits
- Conventional prefixes: `fix:`, `feat:`, `docs:`, `test:`, `refactor:`
- PRs: describe user-visible change, note affected areas, include screenshots for UI

## Git Push Policy
- NEVER push to GitHub without first asking for explicit permission
- Even if the user says "push one last time", ask again on subsequent pushes

## Data & Config
- `server/data/` and `public/auth/` contain sensitive local state; never commit real user data
- `server/data/courses.json` controls which courses (arabic/english/numbers) are locked
- Frontend proxies API to backend via `src/setupProxy.ts` (no CORS issues in dev)
- Server binds to `0.0.0.0` (accessible from network); backend port defaults to 5000
- Copy `.env.example` if env vars needed; backend reads `PORT` env var

## Agent skills

### Issue tracker

GitHub Issues on github.com/ibraheem-abusnineh/ketab. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Metric names

One quantity has one name across every admin screen, the printable report and
the CSV exports. The names live in `src/components/admin/accountRules.ts` and
`src/components/admin/contentLabels.ts`; when a figure needs a new label, add it
there rather than inline, so the same number cannot be called two things.
`CONTEXT.md` records the vocabulary; the spec in `docs/specs/` records why.
