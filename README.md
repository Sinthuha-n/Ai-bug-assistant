# Planora AI Bug Report Assistant

Turns rough bug reports into editable issue drafts and asks for missing details.

> **Milestone 2 scope:** Generates structured English ticket drafts using the OpenAI API (including for mixed Tamil-English reports). Persistence and Planora integration come in later milestones.

## Prerequisites

- **Java 21** (for the Spring Boot backend; Maven Wrapper is included in `backend/`)
- **Node.js 18+** and **npm** (for the React + Vite frontend)
- An **OpenAI API key**

## Environment Setup

Set the backend environment variables before starting the Spring Boot server (never commit secrets or place them in `frontend/`):

```bash
export OPENAI_API_KEY="your-openai-api-key"
export OPENAI_MODEL="gpt-4o-mini"
```

- `OPENAI_API_KEY` (required): OpenAI API key used by the backend.
- `OPENAI_MODEL` (optional, defaults to `gpt-4o-mini`): OpenAI model supporting Structured Outputs (`json_schema`).

## Running Locally (Two Terminals)

### Terminal 1 — Backend (`http://localhost:8080`)

```bash
cd backend
./mvnw spring-boot:run
```

### Terminal 2 — Frontend (`http://localhost:5173`)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. Vite proxies `/api/*` requests to `http://localhost:8080`.

## Sample Reports

Detailed report:

```text
Moved a task to In Progress on the Kanban board, refreshed the page, and it jumped back to To Do.
```

Vague or mixed Tamil-English report:

```text
Board work aagala
```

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

1. Start the backend with `OPENAI_API_KEY` set (see **Running Locally** above).
2. Run the evaluation script with the explicit `--run` flag (required so paid provider calls are never triggered accidentally):

   ```bash
   node eval/run-eval.mjs --run
   ```

   Optional flags:
   - `--url <endpoint>`: override the target endpoint (defaults to `http://localhost:8080/api/bug-reports/draft`)
   - `--out <path>`: override the output JSON path (defaults to `eval/results/latest.json`, which is gitignored)

3. Review the saved responses in `eval/results/latest.json` against `eval/cases.json` using the three checks in `eval/REVIEW_CHECKLIST.md` (preserving key facts, adding no unsupported facts, and asking useful follow-up questions; API failures are counted separately and equivalent phrasing is accepted).
