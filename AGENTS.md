<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project Architecture & Engineering Rules

Refer to the modular rule definitions maintained under [`.agents/rules/`](file:///.agents/rules/):

- **Frontend & UI Rules**: [`.agents/rules/frontend-rules.md`](file:///.agents/rules/frontend-rules.md) — Component-first design, minimalist UI standards, zero layout shifts, and loader consistency.
- **Backend & API Rules**: [`.agents/rules/backend-rules.md`](file:///.agents/rules/backend-rules.md) — Standardized responses, defense-in-depth tenant scoping, rate limiting policies, and authorized tenant caching.

# Workspace Rules

### Documentation & File Management
- **No walkthrough files:** Do not create, update, or generate `walkthrough.md` or any walkthrough-related markdown files.
- **Reference documentation:** Whenever you are unsure of the exact syntax, APIs, or behavior of a library or framework, use the `ctx7` CLI utility (via the `find-docs` skill) to search and retrieve up-to-date documentation.

### Version Control & Git
- **No unsolicited commits:** Never stage, commit, or push changes to Git unless explicitly instructed.
- **Prevent formatting diffs:** Run `npm run lint` before finalizing work to keep git diffs clean.

### Build & Execution
- **Avoid redundant builds:** Do not run `npm start` or `npm build` for changes that do not affect runtime behavior (e.g., documentation, comments, formatting, or minor asset updates).
- **Concurrency:** Dispatch parallel subagents for independent, decoupled tasks to optimize execution speed.

### Skills, CLI & Integrations
- **UI & Frontend Design (`hallmark`):** When building or designing new UI/pages (or when explicitly asked to redesign/audit with Hallmark), refer to the [`hallmark`](file:///.agents/skills/hallmark/SKILL.md) skill alongside [`.agents/rules/frontend-rules.md`](file:///.agents/rules/frontend-rules.md).
- **Supabase (Database & Auth):** Since this project uses Supabase primarily for authentication and Postgres database operations, refer to both [`supabase`](file:///.agents/skills/supabase/SKILL.md) and [`supabase-postgres-best-practices`](file:///.agents/skills/supabase-postgres-best-practices/SKILL.md) whenever working with auth, RLS, schemas, migrations, or SQL queries. Use `npx supabase` alongside `supabase/config.toml` for all Supabase CLI operations, and push schema/RLS/RPC changes to the linked remote project (`npx supabase db push`).
- **Supabase PostgREST & RLS Security Boundary (Critical):** Because Next.js routes use the user-scoped SSR client (`utils/supabase/server.ts`, forwarding the user's JWT as `authenticated`) and Supabase exposes PostgREST HTTP endpoints for the `public` schema, any authenticated user can bypass Next.js and call `public` tables and `authenticated`-granted RPCs directly via `curl` or browser DevTools. Therefore:
  - **Postgres is the primary security boundary:** Never rely solely on Next.js API checks (`checkQuota`, role checks, etc.). Every tenant/role authorization rule, immutability rule, and plan quota must also be enforced in Postgres via RLS policies, `BEFORE INSERT`/`UPDATE` triggers (with `FOR UPDATE` parent-row locking for concurrency), or `SECURITY DEFINER` checks. Next.js checks serve as defense-in-depth and fail-fast UX.
  - **Lock internal RPCs to `service_role`:** Any RPC or mutation that no end-user should ever self-report or invoke directly (e.g., AI usage metering, billing webhooks, system cleanup) must `REVOKE EXECUTE ... FROM public, anon, authenticated` and `GRANT EXECUTE ... TO service_role`, invoked only via `createAdminSupabaseClient()` (`utils/supabase/admin.ts`).
- **Supabase Local Container Limitation:** Do **not** spin up any local Docker containers or run local container/try-out commands (such as `supabase start` or `--local` container workflows), even if a skill suggests doing so. Always operate against the linked remote Supabase project.
- **Vercel (`vercel` CLI):** Whenever deploying, inspecting, or managing Vercel projects, environment variables, domains, or logs, use the `vercel` CLI alongside the [`vercel-cli`](file:///.agents/skills/vercel-cli/SKILL.md) skill.
  - **Never run `vercel env pull`:** Pulling overwrites `.env.local` and breaks the local profile split. To inspect remote env vars, use `vercel env ls`; to change them, update only the specific key in `production` with `vercel env add` / `vercel env update` (do not sync whole files).
  - **Local env profiles (Next.js native):** `.env.development.local` holds **test-mode** Dodo overrides for `npm run dev` (`NODE_ENV=development`), while `.env.local` holds **live-mode** Dodo vars for `npm run build` / `npm start` (`NODE_ENV=production`) plus shared local secrets.
- **Upstash Redis & Rate Limiting (Vercel Marketplace):** Because Upstash Redis is provisioned through the Vercel Marketplace, use the `vercel` CLI for integration/environment management alongside the [`upstash-redis-js`](file:///.agents/skills/upstash-redis-js/SKILL.md) and [`upstash-ratelimit-js`](file:///.agents/skills/upstash-ratelimit-js/SKILL.md) skills whenever working on caching, KV/session storage, or rate limiting.

### Modal & Overlay Design Guidelines
- **Fixed-Frame Multi-Tab Modals (Default for Settings, Inspections & Multi-Section Dialogs):** Lock multi-tab modals (like Linear, Notion, and Slack) to a constant, screen-proportional frame (`md`: `560px × min(82dvh, 560px)`, `lg`: `660px × min(82dvh, 600px)`, `xl`: `768px × min(85dvh, 660px)`) via `fixedHeight` on `components/ui/Modal.tsx`, with a pinned header (title, description, `SegmentedControl` tabs) and pinned footer so only the middle body scrolls internally when content overflows. Never resize a multi-tab modal vertically when switching tabs.
- **Slide-Over Drawers (Alternative for Long, Unbounded, or Secondary Workflows):** Instead of centered modals, workflows with long continuously growing forms, dense record inspectors, or reference panels should slide a full-height panel (`100dvh`) in from the trailing edge (`inline-end`), keeping a constant frame that handles long scrolling content naturally.
- **Tab Clustering Over Long Scrolling:** Prefer clustering related controls and settings into logical tabs (`SegmentedControl`) rather than stacking tall scrollable columns. Allow subtle internal scrolling only for overflow content that genuinely belongs within a single tab.
- **Proportional Scaling Across Viewports:** Maintain balanced width-to-height aspect ratios across ultrawide desktops, laptops, and mobile viewports (`dvh`-clamped heights paired with standardized `max-w` tiers and safe viewport padding) so dialogs never appear overly tall and narrow or overly wide and shallow.
- **Unobtrusive Scrollbars & Scroll Containment:** Always apply `overscroll-behavior: contain` and subtle, auto-fading hairline scrollbars (`.modal-scroll`) so scroll chrome never clutters the surface or scrolls the background page.
- **Standardized Motion & Interaction Behavior:**
  - **Entry/Exit:** `transitions-dev` `06-modal` (`.t-modal`, `.t-modal-backdrop`).
  - **Tab Bar & Panels:** `16-tabs-sliding` (`SegmentedControl`) paired with `08-page-side-by-side` (`ModalTabPanels` `.t-page-slide` directional horizontal glide + subtle cross-blur, `inert` on inactive panels, `--page-exit-enabled: 0` on first paint).
  - **Inline Progressive Disclosure:** `21-accordion` (`.t-acc`) for confirmations, password strength, or expandable details.
  - **In-Modal Overlays:** `07-panel-reveal` (`.t-panel-slide`).
  - **Accessibility & Visual Craft:** Enforce `useFocusTrap`, `Esc` to close (respecting nested back/overlay states), `@media (prefers-reduced-motion: reduce)` guards, logical CSS properties for RTL, layered elevation shadows (`surface-modal` + `surface-card` on a subtle tinted body for card-based modals) instead of nested wireframe borders, and zero pastel/candy callouts or decorative pill badges.

