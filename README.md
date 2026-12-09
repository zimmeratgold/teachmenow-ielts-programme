# TeachMeNow IELTS Institutional Programme Website

A full-stack **Cloudflare Pages + Pages Functions + D1 (SQLite) + Workers AI** web application for running an institutional English Language to IELTS programme powered by [teachmenow.ai](https://teachmenow.ai).

## Key Features

- **Charitable & Institutional Registration & Learner Sign-Up**: Charitable institutions, refugee/migrant support trusts, NGOs, and educational partners register an organisation and enrol individual learners one-by-one or via bulk CSV import, with learner invite codes (`LRN-XXXXXX`) and cohort tracking across:
  - *English Bridge to IELTS: Skills Starter* (A2–early B1)
  - *IELTS Academic (Animation)* & *IELTS Academic (Text)* (B1+–B2 → Band 6.0–7.5)
  - *IELTS Academic Tests* (Mock A diagnostic & Mock B post-practice)
- **Two-Way Communication with `teachmenow.ai`**:
  - **Outbound**: HMAC-SHA256 signed REST calls for institution sync, learner enrolment, single-use SSO launch links, progress pulls, and conversation summary pushes (`sandbox` mode by default; flip `TEACHMENOW_MODE=live` when credentials are set).
  - **Inbound**: Signed webhook endpoint at `POST /api/webhooks/teachmenow` accepting `enrolment.confirmed`, `lesson.completed`, `mock.completed`, `tutor.session_summary`, and `learner.alert`.
  - Built-in **Two-Way Sync Hub & Signed Webhook Simulator** in the coordinator portal.
- **Logged & AI-Summarised Online Conversations**:
  - **Coordinator ↔ Learner Mentor Threads** and **IELTS Speaking & Discussion Rooms** (with optional browser Speech-to-Text transcript capture).
  - Every message is persisted in Cloudflare D1 with timestamps and word counts.
  - One-click structured IELTS summarisation via **Cloudflare Workers AI** (`@cf/meta/llama-3.1-8b-instruct`, with optional OpenAI or local structured fallback), downloadable as Markdown or JSON, and optionally synced back to `teachmenow.ai`.

---

## Local Development

```bash
npm install
cp .dev.vars.example .dev.vars

# Build the frontend and run the full local API + SQLite server on http://127.0.0.1:8788
# (Uses Node 22's built-in SQLite with migrations/0001_init.sql — works on Windows ARM64, macOS, and Linux)
npm run build
npm run dev:api
```

For frontend hot reload alongside the local API server, run `npm run dev:api` in one terminal and `npm run dev` in a second terminal (`http://localhost:5173` proxies `/api/*` to `127.0.0.1:8788`).

On platforms supported by `workerd` (x64 Windows/Linux, macOS), you can also run locally with Wrangler:
```bash
npm run db:migrate:local
npm run dev:cf
```

---

## Deploying to Cloudflare via GitHub

1. **Create a GitHub repository** and push this folder:
   ```bash
   git init -b main
   git add .
   git commit -m "Initial TeachMeNow IELTS Programme website"
   git remote add origin https://github.com/<your-org>/teachmenow-ielts-programme.git
   git push -u origin main
   ```

2. **Create the Cloudflare D1 database**:
   ```bash
   npx wrangler login
   npx wrangler d1 create teachmenow-ielts-db
   ```
   Copy the returned `database_id` into `wrangler.toml`, commit, and push to GitHub.

3. **Apply the database schema to production D1**:
   ```bash
   npm run db:migrate:remote
   ```

4. **Connect GitHub to Cloudflare Pages**:
   - In the Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
   - Select your `teachmenow-ielts-programme` GitHub repository.
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
   - Under **Settings → Functions → Bindings**:
     - Add **D1 database binding**: Variable name `DB` → `teachmenow-ielts-db`
     - Add **Workers AI binding**: Variable name `AI`
   - Under **Settings → Environment variables (Secrets)**:
     - `SESSION_SECRET`: random 32+ character string
     - `TEACHMENOW_WEBHOOK_SECRET`: shared HMAC secret with `teachmenow.ai`
     - `TEACHMENOW_API_KEY`: *(when ready for live mode)* Bearer token from `teachmenow.ai`
     - `TEACHMENOW_MODE`: `sandbox` (initial testing) or `live` (production two-way sync)

Every subsequent `git push` to `main` automatically rebuilds and deploys both the frontend and Cloudflare Pages Functions.

See [`docs/TEACHMENOW_INTEGRATION.md`](docs/TEACHMENOW_INTEGRATION.md) for the complete two-way API and webhook payload reference.
