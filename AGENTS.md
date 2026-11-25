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
- **Supabase (Database & Auth):** Since this project uses Supabase primarily for authentication and Postgres database operations, refer to both [`supabase`](file:///.agents/skills/supabase/SKILL.md) and [`supabase-postgres-best-practices`](file:///.agents/skills/supabase-postgres-best-practices/SKILL.md) whenever working with auth, RLS, schemas, migrations, or SQL queries. Use `npx supabase` alongside `supabase/config.toml` for all Supabase CLI operations.
- **Supabase Local Container Limitation:** Do **not** spin up any local Docker containers or run local container/try-out commands (such as `supabase start` or `--local` container workflows), even if a skill suggests doing so. Always operate against the linked remote Supabase project.
- **Vercel (`vercel` CLI):** Whenever deploying, inspecting, or managing Vercel projects, environment variables, domains, or logs, use the `vercel` CLI alongside the [`vercel-cli`](file:///.agents/skills/vercel-cli/SKILL.md) skill.
- **Upstash Redis & Rate Limiting (Vercel Marketplace):** Because Upstash Redis is provisioned through the Vercel Marketplace, use the `vercel` CLI for integration/environment management alongside the [`upstash-redis-js`](file:///.agents/skills/upstash-redis-js/SKILL.md) and [`upstash-ratelimit-js`](file:///.agents/skills/upstash-ratelimit-js/SKILL.md) skills whenever working on caching, KV/session storage, or rate limiting.

