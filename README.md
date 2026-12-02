# Planora AI Bug Report Assistant

Turns rough bug reports—including vague or mixed Tamil-English notes—into structured, editable English issue drafts with targeted follow-up questions and one-click Markdown export.

## Project Overview

- **Frontend (`frontend/`)**: React + TypeScript + Vite UI with an offline **Try sample** mode, live **Generate Draft** flow, editable ticket fields, and **Copy Markdown** / **Download .md** (`bug-report.md`) export.
- **Backend (`backend/`)**: Spring Boot service exposing `POST /api/bug-reports/draft` backed by the OpenAI Structured Outputs API (`json_schema`).
- **Evaluation (`eval/`)**: 15 synthetic bug reports (`eval/cases.json`), a guarded runner script (`eval/run-eval.mjs`), and a manual scoring checklist (`eval/REVIEW_CHECKLIST.md`).

## Prerequisites

- **Node.js 18+** and **npm** (required for both demo mode and live mode)
- **Java 21** (required only for running the Spring Boot backend)
- An **OpenAI API key** (required only for live AI generation)

## Quick Demo (No Backend or API Key Needed)

1. Start only the frontend:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

2. Open `http://localhost:5173` in your browser.
3. Click **Try sample** to load a realistic sample bug report and its prewritten **Sample draft** locally without calling the backend.
4. Edit **Title**, **Actual Behaviour**, or **Expected Behaviour**, then click **Copy Markdown** or **Download .md** to export `bug-report.md`.

## Live AI Generation (Two Terminals)

### 1. Set Backend Environment Variables

Never commit secrets or place them in `frontend/`:

```bash
export OPENAI_API_KEY="your-openai-api-key"
export OPENAI_MODEL="gpt-4o-mini"
```

- `OPENAI_API_KEY` (required): OpenAI API key used by the backend.
- `OPENAI_MODEL` (optional, defaults to `gpt-4o-mini`): OpenAI model supporting Structured Outputs (`json_schema`).

### 2. Start Backend and Frontend

**Terminal 1 — Backend (`http://localhost:8080`)**

```bash
cd backend
./mvnw spring-boot:run
```

**Terminal 2 — Frontend (`http://localhost:5173`)**

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`, paste a rough bug report (e.g., `Board work aagala`), and click **Generate Draft** to see the **AI-generated draft**. Vite proxies `/api/*` requests to `http://localhost:8080`.

## API Endpoint

- `POST /api/bug-reports/draft`
  - Request body: `{"reportText": "..."}`
  - Returns `400 Bad Request` when `reportText` is missing or whitespace-only.
  - Returns `503 Service Unavailable` if `OPENAI_API_KEY` is not configured.
  - Returns `502 Bad Gateway` or `504 Gateway Timeout` if the provider fails, times out, or returns an invalid draft.
  - Returns `200 OK` with `title`, `actualBehaviour`, `expectedBehaviour`, and `missingQuestions`.

## Exported Markdown Example

Using **Copy Markdown** or **Download .md** (`bug-report.md`) exports the current edited draft and omits any empty sections:

```markdown
# Task returns to To Do after refreshing the Kanban board

## Actual behaviour

After moving a task to In Progress, refreshing the board shows it in To Do again.

## Expected behaviour

The task should stay in In Progress after refreshing.

## Open questions

- Which browser were you using?
- Does this happen every time?
```

## Evaluation

An evaluation suite of 15 synthetic bug reports (detailed, vague, and mixed Tamil-English across web, mobile, and backend) lives in `eval/cases.json`.

1. Start the backend with `OPENAI_API_KEY` set.
2. Run the evaluation script with the explicit `--run` flag (required so paid provider calls are never triggered accidentally):

   ```bash
   node eval/run-eval.mjs --run
   ```

   Optional flags:
   - `--url <endpoint>`: override the target endpoint (defaults to `http://localhost:8080/api/bug-reports/draft`)
   - `--out <path>`: override the output JSON path (defaults to `eval/results/latest.json`, which is gitignored)

3. Review the saved responses in `eval/results/latest.json` against `eval/cases.json` using the three checks in `eval/REVIEW_CHECKLIST.md` (preserving key facts, adding no unsupported facts, and asking useful follow-up questions; API failures are counted separately and equivalent phrasing is accepted).

## Deploying Static Demo (Vercel)

To deploy the frontend as a public static portfolio demo without a backend:

1. Create a new Vercel project connected to this repository.
2. Configure the project settings:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add the build-time environment variable:
   - `VITE_DEMO_MODE=true`
4. Deploy. In demo mode, **Try sample**, draft editing, **Copy Markdown**, and **Download .md** work offline, while **Generate Draft** is hidden with a note explaining that live AI generation is available when running the backend locally.

To preview the demo build locally:

```bash
cd frontend
npm run build:demo
npm run preview
```
