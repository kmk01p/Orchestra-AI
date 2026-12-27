# Orchestra: talk to one team lead, and an AI team does the work (v1.0.1)

English · [한국어](README.ko.md)

[![AI team members working at their desks in the Orchestra office](docs/screens/office-en.jpg)](https://orchestra-ai-team.vercel.app/demo?lang=en&start=office)

The office shows who is working on what. Click the picture to try the live demo, no install needed.

Orchestra is a free, non-profit app that gives you an AI team. You only talk to one **team lead**. The lead splits the work, hands it to the right **members**, another member reviews it, and you approve only what can't be undone (sending, publishing, paying).

The desktop app can run an AI on your own computer: it checks your memory, chip and free space, recommends a model that fits, and downloads it with one button. No key needed. For bigger jobs, add free AI keys (Gemini, Groq, OpenRouter free models, or any OpenAI-compatible address). With neither, it runs in trial mode with sample answers.

## Get started

### Desktop app (Mac, Windows and Linux)

No sign-up, no Docker. Your projects stay on your computer. Text you ask the team to work on goes only to the AI you connect.

| Computer | File | First start |
|---|---|---|
| Mac with Apple chip (M1 or later) | `Orchestra-1.0.1-mac-arm64.zip` | Unzip, move Orchestra to Applications, open it. If macOS blocks it: System Settings › Privacy & Security › **Open Anyway** |
| Mac with Intel chip | `Orchestra-1.0.1-mac-x64.zip` | Same as above |
| Windows 10 / 11 | `Orchestra-1.0.1-win-x64.exe` | Open it. If SmartScreen appears: **More info › Run anyway** |
| Linux: Ubuntu 22.04 or later, Mint, Debian (64-bit Intel/AMD) | `Orchestra-1.0.1-linux-x64.deb` | Open it with the software installer, or run `sudo apt install ./Orchestra-1.0.1-linux-x64.deb` in the download folder. Then open Orchestra from the app menu |
| Other Linux (64-bit Intel/AMD) | `Orchestra-1.0.1-linux-x64.AppImage` | Right-click › Properties › allow running as a program, then double-click |

The app is not officially signed or notarized yet, so Windows or macOS may show a warning.

The Linux builds were tested on virtual Ubuntu 22.04 and 24.04, not yet on a real Linux PC or on Debian, Mint or Fedora.

**Check your file:** installers are on [GitHub Releases](https://github.com/kmk01p/Orchestra-AI/releases/tag/v1.0.1), with their SHA-256 checksums in [SHA256SUMS.txt](https://github.com/kmk01p/Orchestra-AI/releases/download/v1.0.1/SHA256SUMS.txt). Run `shasum -a 256 <file>` on Mac, `sha256sum <file>` on Linux or `Get-FileHash <file>` in Windows PowerShell. If the value matches (capital letters don't matter), it is the file we uploaded. If not, don't open it.

Data folder: Mac `~/Library/Application Support/Orchestra`, Windows `%APPDATA%\Orchestra`, Linux `~/.config/Orchestra`. Keep `data/secret.key` together with your data: it unlocks your saved AI keys.

### With Docker

Install Docker Desktop, then double-click `start-mac.command` or `start-windows.bat`. It opens http://localhost:3000. This version also includes web search (SearXNG) and running code in a sandbox.

### On a server for several people

Use `docker-compose.prod.yml`. It turns on accounts (`AUTH_MODE=accounts`). See [docs/05-deploy.md](docs/05-deploy.md). Never expose the default local mode to the internet: it has no login.

## What you can do

- **Projects**: make as many as you like. Click one to see its team, progress and results, then keep working, start over or delete it.
- **Six kinds**: Company, School, Team project, Creator studio, Group or event, Personal. Pick from over 150 fields or type your own, then choose how much the team covers, from A to Z.
- **A lead that leads**: 47 researched guides (online shop, alternative school, international development and more) give each project a roadmap by stage, a checklist of things people forget, and numbers to watch. The lead plans each week, suggests the next step and asks when a request is unclear.
- **Time limits you set**: decide how long one task may take, from 10 minutes to 24 hours or no limit, for the whole team or for one member who does slow work such as video.
- **Live screens**: when the team makes a website, shop or app screen, you see it running and can click through it, not just read the code. React and Next.js screens work too, with nothing to install. It runs in a sealed box with no access to your data.
- **Results library**: every report, table, text and code file in one place, with search, stars and bulk download.
- **Video call with an agent**: call the lead or any member and talk face to face with their avatar, which speaks and listens. In the desktop app, speech recognition (Whisper, a 190 MB download) runs on your computer, so your voice stays there. Your camera picture is never sent anywhere. What you ask for on a call goes to the lead as normal work.
- **LLM Wiki**: the team reads your wiki before working and saves finished work to it. Create a new one, add PDFs or notes and let the team turn them into linked pages, or connect a folder made by [LLM Wiki](https://github.com/nashsu/llm_wiki) or Obsidian. You can also connect the LLM Wiki app itself over MCP. Existing text is never changed or deleted.
- **AI on your computer** (desktop app): five free models, each in three precisions (Q4, Q6, Q8), picked to fit your machine. Pause and resume the download, switch or delete any time. It helps with light work and takes over when your other AIs hit their free limits. Work it does never leaves your computer.
- **Any AI**: pick from 300+ providers, paste a key, or type any OpenAI-compatible address. Several at once.
- **Plugins**: connect MCP servers (Notion, Gamma, Canva and more) or a folder of notes. Creating or changing anything outside needs your approval.
- **Tutorial**: the first time you open a project, a short tour shows every page. The **?** button plays it again.
- **Office**: a 3D office where you see who is doing what. Zoom, drag, or go full screen. Ten designs to choose from.
- **Long documents** up to 300 pages, with a plan and a deadline before the work starts.
- **Deadlines and routines**: "by Friday", "every Monday at 9". Routine times are in Korea Standard Time for now.
- **Files**: PDF, Word, Excel, PowerPoint, HWPX as reference. Results download as Word, Excel, PowerPoint, HWPX or PDF.
- **38 languages**: English and Korean are built in. Your own AI translates the rest once.

## Development

Needs Node.js 22 or later.

```bash
npm ci
cp .env.example .env        # set ORCH_DATA_DIR=./data to use the built-in database (no Postgres needed)
npm run dev                 # http://localhost:3000
```

Build the desktop app:

```bash
npm run build
cd desktop && npm ci         # the build also downloads the local AI engine (llama.cpp and Node.js, versions and checksums pinned)
npm run mac                 # or: npm run win
```

Checks:

```bash
npm run typecheck
node scripts/i18n-extract.mjs                       # must say 0 missing
node scripts/e2e-v21.mjs http://localhost:3000      # local mode and projects
node scripts/e2e-preview.mjs http://localhost:3210 http://localhost:4555/v1   # live screens of web results (needs Playwright and scripts/fake-ai.mjs)
node scripts/e2e-local.mjs                          # which local model fits which computer (add addresses to test the running desktop app, see the file)
node scripts/e2e-v22.mjs http://localhost:3210 http://localhost:4555/v1   # roadmap, library, any AI, plugins (needs scripts/fake-ai.mjs)
node scripts/e2e-wiki.mjs http://localhost:3210 http://localhost:4555/v1   # LLM Wiki and calls with members (needs scripts/fake-ai.mjs)
npx tsx scripts/check-tools.mts                      # checks on tool arguments and code, no AI needed
```

The other test suites and the design notes are in [README.ko.md](README.ko.md).

## How it works

```
Browser or desktop window (Next.js, three.js)
   ▼
Next.js API ──▶ jobs table ──▶ engine: lead plans → member works → another member reviews → you approve
   ▼
Postgres 16 + pgvector, or the built-in PGlite in the desktop app
(row-level security keeps projects apart; the rules are enforced by database triggers)
```

## Usage statistics

Off until you say yes. After the first real result, the desktop app asks once whether it may send anonymous counts: runs, results, tokens, answers to a one-question survey ("How long would this have taken you by hand?"), app version, operating system and a random install number. Titles, chats, files, names and AI keys are never sent. Practice-mode runs are not counted. Change it any time in **Cost & safety**, or set `USAGE_URL=off` to remove the feature. The code is in `src/lib/usage.ts` and `db/migrations/028_usage.sql`.

## Contact

Questions, bug reports and ideas: [contact.orchestraai@gmail.com](mailto:contact.orchestraai@gmail.com)

## Third-party data

The AI provider list in `src/lib/ai/catalog.json` comes from [models.dev](https://models.dev) (MIT). See [THIRD_PARTY.md](THIRD_PARTY.md).

## License

Not decided yet. Until a `LICENSE` file is added, all rights are reserved.
