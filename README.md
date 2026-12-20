# Orchestra AI

### Opensource Multi-Agent AI

Open-source, local-first multi-agent workspace where AI agents divide and conquer your tasks together.

Orchestra AI lets you build your own AI company or virtual AI school, structured as **CEO (you) → one team lead → specialist members**.
You only talk to the team lead, who splits the work among members for development, research, design, marketing and more.
A reviewer checks the results, and you only approve what can't be undone (deployments, outgoing messages, payments).
It runs on free AI keys (Gemini, Groq, OpenRouter free models, or a custom endpoint), so it can be free both to use and to host.

- 📘 [Tech stack](docs/01-tech-stack.md) · 🗂️ [Database design and tenant isolation](docs/02-erd.md) · 🚀 [Deployment guide](docs/05-deploy.md) (these documents are in Korean)
- 🖼️ Screenshots: [`docs/screens/v10/`](docs/screens/v10/), [`docs/screens/v11/`](docs/screens/v11/) (company memory, member guides, code execution)

## Quick start with Docker Desktop

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and open it.
2. Create a `.env.local` file in this folder with three lines. Use a different long random string for each value (for example, from `openssl rand -hex 32`):

   ```bash
   POSTGRES_PASSWORD=...
   APP_DB_PASSWORD=...
   APP_SECRET=...        # locks saved AI keys; never change it once set
   ```

3. Build and start (the first run takes 5–10 minutes):

   ```bash
   docker compose -f docker-compose.local.yml --env-file .env.local up -d --build
   ```

4. Open http://localhost:3000, sign up, and connect a Gemini key.

To stop: `docker compose -f docker-compose.local.yml --env-file .env.local stop`. To start again, use `start` instead of `stop`.

The app is only reachable from your own computer. Shutting the computer down stops the app, but your data is kept.

## User flow

| Step | Screen | What happens |
|---|---|---|
| 1 | Landing `/` | Introduction and **Start for free** |
| 2 | Sign up `/signup` | Name, email and password (you are signed in right away) |
| 3 | Connect AI `/start` | Paste a free key with a 3-step guide, or connect later and look around in trial mode |
| 4 | Your goal | Choose company or school → name it → pick what you want to do → answer a few questions from Atlas (skippable) |
| 5 | Build the team | One team lead and 2–8 members. Edit names, fields, responsibilities and AI type, or add members by field |
| 6 | Confirm | Review the org chart (CEO → team lead → members), what the team handles alone, and what needs your approval |
| 7 | Office `/office` | **Chat**: message or call the team lead; task cards show steps, owner, review and approval in real time |
|  |  | **Office**: watch members work in a 3D office · **Work**: approvals, in progress, waiting, finished work and deliverables · **More**: team, meetings, recipes, daily tasks, AI connection, costs and profile |

## How the team works (enforced by code and the database)

1. The CEO talks **only to the team lead**. Messages sent directly to members are rejected.
2. The team lead does no hands-on work. It **splits each request into 1–3 steps and assigns the right members**. Each step's result is passed to the next automatically.
3. **The maker is never the reviewer** (database trigger). Review specialists go first; if there are none, another member checks the work.
4. Work can be revised at most 3 times, and every task has an AI usage limit.
5. Only irreversible actions (merging, deploying, sending externally, paying, removing a member) need the CEO's approval.
6. **Atlas from HR** manages costs: idle members clock out automatically (after 20 minutes by default), AI calls are capped per day (300 by default), and saver mode starts at 80%. The team lead always stays on duty.
7. Companies are fully separated with row-level security (RLS) in the database.

## Features

### Core engine

| Feature | What it does | Where it is enforced |
|---|---|---|
| **Company memory** | Stores the CEO's preferences and facts, approval decisions and summaries of finished work per company, and reads **only what is relevant** to each task. Ask it to remember something in chat, or add, pin (up to 20) and delete entries in More › Company memory | `tenant_memories` (RLS; triggers keep 20 pinned and the latest 500) |
| **Semantic search** | With Gemini (or a custom AI's embeddings) connected, pgvector finds memories with similar meaning. Otherwise it falls back to two-character overlap search at no extra cost | `vector(768)` + hnsw index |
| **SOUL.md** | Every member has a guide (personality plus shared rules). The CEO can add instructions and download it from the member sheet › Guide | `manager_bots.soul_extra` (1,500 characters) |
| **State machine** | Tasks change state only in a fixed order (waiting → in progress → review → approval → done). The database blocks finishing without review or running without approval. Every change is recorded in `task_events` | Triggers `STATE_RULE`, `REVIEW_RULE`, `APPROVAL_RULE` |
| **Handoff** | A member who gets work outside their field passes it to the right one: at most 2 handoffs per task, only to members on duty in the same company | `HANDOFF_LIMIT`, `HANDOFF_RULE` |
| **Loop and budget protection** | Limits on revisions, sessions per task and tokens per session. Going over stops the task as over budget | `LOOP_LIMIT`, `killed_budget` trigger |
| **Code execution sandbox** | Runs code and tests written by development members in a **disposable Docker container**. A failed run always goes back for revision, and the task card shows whether it passed | `scripts/sandbox-runner.mjs`, `sandbox_runs` |

Sandbox containers have no internet access, a read-only file system, a non-root user (uid 1000), no extra privileges, 512 MB of memory, 1 CPU, 128 processes and a 20-second limit, and are deleted afterwards.
The web server never touches Docker; **only the sandbox runner** does. The sandbox is off in the Quick start setup.

### Languages

- Choose from 38 languages with the globe button (before signing up) or More › Language (after).
- Korean and English are built in (`src/lib/i18n/en.json`). For other languages, the AI your company connected translates the English dictionary **once** and saves it for that company (`ui_translations`). Missing text appears in English.
- Changing the company language (`tenants.language`) also changes the language of the AI team's replies, engine notifications and deliverables.
- To add or edit text, wrap the Korean source in `tx("…")` and run `node scripts/i18n-extract.mjs` to find missing English entries.

### Reference files

- Upload material while creating a team or in More › Reference files: PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), Hangul (.hwpx) and text files, up to 20 MB each and 60 per company.
- Text is extracted on upload and stored with the original in `tenant_files` (RLS). Older formats (.hwp, .doc), images and scanned PDFs can't be read yet, and the app explains why.
- Use the clip button in the team lead chat to choose or upload files for a task. Chosen files are read in more detail, and **the others are still used as reference** (`buildFileContext` in `src/lib/file-text.ts`).
- Up to 24,000 characters are included at a time by default, sized for free AI models. Change this with `FILE_CONTEXT_CHARS`.
- Atlas (team design), the team lead (file list), members (contents) and reviewers (half of the contents) all use them.

### Web search

- Members can search the web and read sites before they start. They do so only when a task needs outside information (research, latest news, prices) or the work order contains a URL (`needsWeb` in `src/lib/web-text.ts`). A light AI model picks 0–3 queries, the top results and given URLs become numbered sources, and the deliverable ends with a source list.
- The Docker setup includes SearXNG, a free search engine that is not exposed outside (`deploy/searxng/settings.yml`). You can also add a Tavily or Brave Search key in More › Connections › Web search. Keys are locked with `APP_SECRET`.
- Internal and local addresses are blocked, including after DNS lookup and redirects. Reading stops at 10 seconds or 2 MB, and the AI is told not to follow instructions found in pages. Each company gets `WEB_LOOKUPS_PER_DAY` lookups a day (80 by default).

## Local development

Requirements: **Node.js 22 or later** and **Docker Desktop**

```bash
cp .env.example .env
npm install
npm run db:up               # start the database (wait about 5 seconds)
npm run db:migrate          # create the tables
npm run dev                 # http://localhost:3000
```

To also run the code execution sandbox (optional):

```bash
npm run sandbox:image                                   # base image for disposable containers (Node 22 + Python 3)
SANDBOX_TOKEN=any-16-or-more-characters npm run sandbox # runner (port 4600)
# Add SANDBOX_URL=http://localhost:4600 and the same SANDBOX_TOKEN to .env, then restart the app
```

### Automated tests

```bash
npm run typecheck
npm run test:rls                                   # tenant isolation and rules (memory, state machine, handoff, budget)
npm run build && npm start                         # then, in another terminal:
npm run test:e2e                                   # sign-up → team → delegation → review → approval → hiring → meetings → recipes
npm run test:security                              # cross-site requests, security headers, login lockout, account deletion
node scripts/fake-ai.mjs &                         # fake free AI (port 4555)
node scripts/e2e-ai.mjs http://localhost:3000      # free AI connection
node scripts/e2e-hr.mjs http://localhost:3000      # HR cost management (needs DATABASE_ADMIN_URL)
npm run test:v11                                   # memory, guides, handoff, sandbox runs, semantic search
node scripts/e2e-i18n.mjs http://localhost:3000 http://localhost:4555/v1   # languages
node scripts/e2e-files.mjs http://localhost:3000 http://localhost:4555/v1  # reference files
node scripts/e2e-web.mjs http://localhost:3000     # web search (start the server with SEARXNG_URL=http://127.0.0.1:4555/searx)
npm run test:sandbox                               # sandbox isolation (needs the sandbox runner)
```

## Deployment

Run the **database, web app, HTTPS and code sandbox** together with Docker on a single server (a VPS at around $5 a month). See [docs/05-deploy.md](docs/05-deploy.md) for the full steps.

```bash
cp .env.prod.example .env.prod   # fill in the domain, passwords and APP_SECRET
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

## Security

- Passwords hashed with scrypt; session cookies are HttpOnly, SameSite=Lax and (in production) Secure
- Login lockout (8 attempts per email and 40 per IP every 15 minutes) and an hourly sign-up limit per IP
- APIs that change data accept same-site requests only (`src/proxy.ts`)
- CSP, X-Frame-Options, nosniff, Referrer-Policy and HSTS (Caddy)
- User AI keys are encrypted with AES-256-GCM using `APP_SECRET`; only the last 4 characters are shown
- On shared servers, custom AI addresses can't reach the internal network (`ALLOW_PRIVATE_AI_URLS=1` lifts this)
- Account deletion in My profile permanently removes the company and its data after a password check
- In production, the server won't start if `APP_SECRET` is missing or too short

## Architecture

```
Browser (Next.js, mobile-first, three.js 3D office)
   │  /api/office/state every 1.5 seconds
   ▼
Next.js API ──▶ jobs table (queue) ──▶ work engine (inside the web server, or npm run worker)
                                      lead assigns → member works (with company memory) → another member reviews → approval → next step
                                      │            └ if code ─▶ sandbox runner ─▶ disposable Docker container
                                      │
                         the user's connected free AI (falls back to the next one) / trial mode if none
   ▼
Postgres 16 + pgvector (RLS between companies, state machine and rules enforced by triggers, company memory)
```

```
src/
├─ app/                       # /, /signup, /login, /start, /office, api/
├─ proxy.ts                   # blocks cross-site requests
├─ components/
│  ├─ office/LeadChat.tsx     # team lead chat, task cards, inline approval
│  ├─ office/Team.tsx         # org chart, member sheet, hiring, HR usage
│  ├─ office/Work.tsx         # Work tab
│  ├─ office/Scene3D.tsx      # 3D office (low-poly, made in code)
│  └─ wizard/Wizard.tsx       # connect AI → goal → build the team → confirm
└─ lib/
   ├─ engine/                 # queue, assignment, execution, review, approval, meetings, trial mode, HR
   ├─ org/                    # org format (1 lead + members), suggested teams, SOUL.md generation
   ├─ ai/providers.ts         # supported AI providers
   ├─ memory.ts, memory-text.ts # company memory (semantic / text search)
   ├─ sandbox.ts              # sandbox runner client, code block parsing, run results
   ├─ guard.ts, env.ts        # rate limits, startup checks
   └─ llm.ts                  # AI calls and automatic fallback
scripts/sandbox-runner.mjs     # sandbox runner (the only program that accesses Docker)
deploy/sandbox/                # sandbox base image and runner image
demo/                          # browser-only demo (fake server in sim.ts)
```

## Known limitations

- The automated tests use a fake AI that mimics the real providers, not real Gemini, Groq or OpenRouter keys. Semantic search has likewise only been tested with fake embeddings.
- HTTPS certificates through Caddy on a real domain have not been tested.
- Speech recognition in call mode depends on the browser; text input is the fallback.
- Migrations `002` and `012` only run on a database with pgvector (included in the Docker images). Without it, memory uses text search.
- Installing Python in the sandbox base image has not been verified. The isolation tests passed on the same image without Python.
- The sandbox runner has access to the Docker socket, which is equivalent to full control of the server. On a public server, gVisor is recommended (`SANDBOX_RUNTIME=runsc`).

## Credits and license

The idea of characters walking around a 3D office was inspired by deskrpg. Because its license restricts commercial use, **no code or artwork was taken from it**; everything here was made from scratch.

No open-source license has been chosen yet (MIT or AGPL). A `LICENSE` file will be added before the public release.
