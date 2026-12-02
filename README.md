# Planora AI Bug Report Assistant

Turns rough bug reports—including vague or mixed Tamil-English notes—into structured, editable English issue drafts with targeted follow-up questions and Markdown export.

## Tech Stack

- **Frontend:** React, TypeScript, Vite
- **Backend:** Java 21, Spring Boot, Maven Wrapper, Bean Validation
- **AI Integration:** OpenAI Chat Completions API with Structured Outputs (`json_schema`)
- **Testing & Evaluation:** JUnit 5 / MockMvc / MockRestServiceServer, Vitest / Testing Library, Node evaluation runner

## Try the Demo

- **Public Demo URL:** Pending deployment (see [Deploying Static Demo (Vercel)](#deploying-static-demo-vercel) below to publish to Vercel).
- **Local Demo Preview (no backend or API key required):**

  ```bash
  cd frontend
  npm install
  npm run build:demo
  npm run preview
  ```

  Open the preview URL, click **Try sample**, edit any field in the **Sample draft**, and export via **Copy Markdown** or **Download .md** (`bug-report.md`).

## How It Works

**Rough report → Structured AI draft → Human review → Markdown export**

1. **Rough report:** Paste an unstructured, vague, or mixed Tamil-English bug report.
2. **Structured AI draft:** In live mode, the Spring Boot backend calls the OpenAI API with a strict JSON schema to produce a concise English `title`, `actualBehaviour`, `expectedBehaviour` (or `""` if unclear), and targeted `missingQuestions`. In the static public demo (`VITE_DEMO_MODE=true`), **Try sample** loads a prewritten **Sample draft** locally with no backend calls.
3. **Human review:** Edit the title, actual behaviour, and expected behaviour directly in the UI before exporting.
4. **Markdown export:** Copy formatted Markdown to the clipboard or download `bug-report.md` (empty sections are omitted).

## Prerequisites

- **Node.js 18+** and **npm** (for the React + Vite frontend and evaluation script)
- **Java 21** (for the Spring Boot backend; Maven Wrapper is included in `backend/`)
- An **OpenAI API key** (for live AI generation)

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

An evaluation suite of 15 synthetic bug reports (detailed, vague, and mixed Tamil-English across web, mobile, and backend) lives in [`eval/cases.json`](./eval/cases.json).

1. Start the backend with `OPENAI_API_KEY` set.
2. Run [`eval/run-eval.mjs`](./eval/run-eval.mjs) with the explicit `--run` flag (required so paid provider calls are never triggered accidentally):

   ```bash
   node eval/run-eval.mjs --run
   ```

   Optional flags:
   - `--url <endpoint>`: override the target endpoint (defaults to `http://localhost:8080/api/bug-reports/draft`)
   - `--out <path>`: override the output JSON path (defaults to `eval/results/latest.json`, which is gitignored)

3. Score the saved responses in `eval/results/latest.json` against [`eval/cases.json`](./eval/cases.json) using the three checks in [`eval/REVIEW_CHECKLIST.md`](./eval/REVIEW_CHECKLIST.md) (preserving key facts, adding no unsupported facts, and asking useful follow-up questions; API failures are counted separately and equivalent phrasing is accepted).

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
