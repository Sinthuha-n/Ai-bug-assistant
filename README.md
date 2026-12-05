# Developer Toolkit — Complexity Analyzer & AI Bug Assistant

A full-stack developer toolkit featuring a **Software Project Complexity Analyzer** (public GitHub snapshot inspection, static metrics, explainable `v1.0.0` complexity scoring, side-by-side comparison, and Java/TypeScript AST/lexer analysis) alongside an **AI Bug Assistant** (rough/mixed Tamil-English bug reports → structured AI drafts → human review → Markdown export, duplicate search, and GitHub issue publishing).

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite
- **Backend:** Java 21, Spring Boot 3.5, Maven Wrapper, JavaParser, Spring Security OAuth2 Resource Server
- **Database:** PostgreSQL 17 (full-text search, optional `pgvector` embeddings, atomic per-user daily quotas)
- **AI & External APIs:** OpenAI Chat Completions Structured Outputs (`json_schema`), OpenAI Embeddings, GitHub REST API
- **Testing & CI:** JUnit 5 / MockMvc / MockRestServiceServer, Vitest / Testing Library, GitHub Actions

## Try the Demo

- **Public Demo URL:** Pending deployment (see [Deploying Static Demo (Vercel)](#deploying-static-demo-vercel) below to publish to Vercel).
- **Local Demo Preview (no backend, database, or API key required):**

  ```bash
  cd frontend
  npm install
  npm run build:demo
  npm run preview
  ```

  In demo mode (`VITE_DEMO_MODE=true`), all three sample workflows run offline with zero API requests:
  - **Home → Try sample (`/analyzer`)**: Inspect the **Sample analysis** score, category bars, file evidence, and **Sample code analysis**.
  - **Compare → Try sample comparison (`/compare`)**: Compare two sample snapshots, switch baselines, and inspect point deltas and `"Not measured"` categories.
  - **Bug Assistant → Try sample (`/bug-assistant`)**: Edit the **Sample draft** title/behaviour fields and export via **Copy Markdown** or **Download .md** (`bug-report.md`).

## How It Works

**Rough report → Structured AI draft → Human review → Markdown export**

1. **Rough report:** Paste an unstructured, vague, or mixed Tamil-English bug report.
2. **Structured AI draft:** In live mode, the Spring Boot backend calls the OpenAI API with a strict JSON schema to produce a concise English `title`, `actualBehaviour`, `expectedBehaviour` (or `""` if unclear), and targeted `missingQuestions`. In the static public demo (`VITE_DEMO_MODE=true`), **Try sample** loads a prewritten **Sample draft** locally with no backend calls.
3. **Human review:** Edit the title, actual behaviour, and expected behaviour directly in the UI before exporting.
4. **Markdown export:** Copy formatted Markdown to the clipboard or download `bug-report.md` (empty sections are omitted).

## Prerequisites

- **Node.js 18+** and **npm** (for the React + Vite frontend and evaluation script)
- **Java 21** (for the Spring Boot backend; Maven Wrapper is included in `backend/`)
- **PostgreSQL 17** (for issue storage and duplicate search; install the `pgvector` extension for semantic search, or run without it to use PostgreSQL full-text search)
- An **OpenAI API key** (for live AI generation and optional embeddings)

## Live AI Generation (Two Terminals)

### 1. Set Backend Environment Variables

Never commit secrets or place them in `frontend/`:

```bash
export OPENAI_API_KEY="your-openai-api-key"
export OPENAI_MODEL="gpt-4o-mini"
```

- `OPENAI_API_KEY` (required): OpenAI API key used by the backend.
- `OPENAI_MODEL` (optional, defaults to `gpt-4o-mini`): OpenAI model supporting Structured Outputs (`json_schema`).
- `OPENAI_EMBEDDING_MODEL` (optional, defaults to `text-embedding-3-small`): OpenAI embedding model used when `pgvector` is available.
- `DB_URL`, `DB_USER`, `DB_PASSWORD` (optional): PostgreSQL connection settings (default: `jdbc:postgresql://localhost:5432/bug_assistant`).
- `SEMANTIC_SEARCH_ENABLED` (optional, defaults to `true`): set to `false` to force PostgreSQL full-text search.
- `GITHUB_TOKEN` (optional, required for publishing): GitHub fine-grained personal access token scoped to your test repository with **Issues: Read and write** permission.
- `GITHUB_READ_TOKEN` (optional): Separate read-only GitHub token used only for `POST /api/repositories/inspect` if you hit unauthenticated rate limits (unauthenticated requests work by default for public repositories).
- `GITHUB_ALLOWED_REPOSITORIES` (optional, required for publishing): Comma-separated allowlist of `owner/repo` repositories (e.g., `your-user/bug-assistant-test`).

To create a fine-grained GitHub token for a dedicated test repository:
1. Open GitHub **Settings → Developer settings → Personal access tokens → Fine-grained tokens**.
2. Restrict **Repository access** to **Only select repositories** and choose your dedicated test repository.
3. Under **Repository permissions**, grant **Issues: Read and write** (and leave all other permissions unset).
4. Export `GITHUB_TOKEN` and `GITHUB_ALLOWED_REPOSITORIES` in the backend terminal only (never in `frontend/` or Git).

Create the PostgreSQL database before starting the backend:

```bash
psql -d postgres -c "CREATE DATABASE bug_assistant;"
```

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

## API Endpoints

- `POST /api/bug-reports/draft` — Generates a structured draft (`400` on blank input, `503` if `OPENAI_API_KEY` is missing, `502`/`504` on provider failure/timeout).
- `POST /api/bug-reports/refine` — Refines an existing draft using answered follow-up questions.
- `POST /api/issues/import` — Imports or updates existing issues in PostgreSQL by `(projectId, issueId)`.
- `POST /api/issues/similar` — Returns up to 3 **Potential duplicates** scoped to `projectId` (uses `pgvector` semantic search when available, falling back to PostgreSQL full-text search).
- `GET /api/projects` — Lists imported `projectId` values.
- `GET /api/github/repositories` — Lists allowed `owner/repo` destinations configured on the backend.
- `POST /api/github/issues` — Publishes an issue to an allowlisted GitHub repository after explicit user confirmation in the UI (shows destination repository, edited title, and Markdown body without repeating the title).
- `POST /api/repositories/inspect` — Validates a public `https://github.com/owner/repo` URL and returns the canonical repository name, default branch, commit SHA (`shortSha`), non-generated file tree, and measured metrics for that exact commit snapshot.

### Repository Metrics & Counting Rules

Supported stacks: **React / TypeScript** and **Spring Boot (Java / Kotlin + SQL)**. Files are read as plain text or structured JSON/XML directly from the inspected commit SHA (`?ref=<commitSha>`) and are never executed.

- **Exclusions & Limits:** Excludes `node_modules/`, `dist/`, `target/`, `.git/`, `build/`, `vendor/`, `.next/`, `out/`, `__pycache__/`, `.venv/`, lockfiles (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `bun.lockb`), minified files (`*.min.js`, `*.min.css`), and binaries. Content reads are capped at 60 files, 100 KB per file, 1 MB total, and 10 seconds per request.
- **Measurement Status:** Each metric reports `MEASURED`, `PARTIAL` (when the GitHub tree is truncated, a limit is reached, or a file read fails), or `NOT_MEASURED` (when no applicable files exist or none could be read).
- **Source Files:** Non-test files with extensions `.ts`, `.tsx`, `.js`, `.jsx`, `.java`, `.kt`, `.sql`, `.css`, `.scss`, `.html`.
- **Nonblank Source Lines:** Non-whitespace lines (including comments) across readable non-test source files.
- **Modules:** Distinct `package.json` / `pom.xml` directory roots plus distinct immediate subdirectories under `src/`.
- **Runtime Dependencies:** Count of keys in `dependencies` in `package.json` plus non-test `<dependency>` blocks in `pom.xml`.
- **Dev & Test Dependencies:** Count of keys in `devDependencies` in `package.json` plus `<dependency>` blocks with `<scope>test</scope>` in `pom.xml`.
- **Spring MVC Routes:** Occurrences of `@GetMapping`, `@PostMapping`, `@PutMapping`, `@DeleteMapping`, `@PatchMapping`, and `@RequestMapping` in non-test `.java`/`.kt` files.
- **SQL Tables:** Case-insensitive `CREATE TABLE` declarations in `.sql` files.
- **Test Files:** Non-generated files matching `*.test.*`, `*.spec.*`, `*Test.java`, `*Tests.java`, `*IT.java`, or located under `__tests__/` or `src/test/`.

### Complexity Scoring Rubric (`v1.0.0`)

Estimates implementation complexity (0–100) from measured metrics at the inspected `commitSha`. It does **not** grade code quality or security, and test file counts are reported separately.

| Category | Weight | Inputs | Thresholds (`0–100`) |
| --- | --- | --- | --- |
| **Codebase Size** | `25%` | `source_files` + `nonblank_source_lines` (averaged) | Files: `0`→0, `1–10`→25, `11–30`→50, `31–75`→75, `76+`→100; Lines: `0`→0, `1–500`→25, `501–2000`→50, `2001–5000`→75, `5001+`→100 |
| **Architecture Signals** | `20%` | `modules` | `0–1`→15, `2–3`→40, `4–6`→65, `7–12`→85, `13+`→100 |
| **Dependencies** | `20%` | `runtime_dependencies` | `0`→0, `1–5`→25, `6–15`→50, `16–30`→75, `31+`→100 |
| **API Surface** | `20%` | `spring_routes` | `0`→0, `1–5`→30, `6–15`→60, `16–30`→85, `31+`→100 |
| **Database Structure** | `15%` | `sql_tables` | `0`→0, `1–2`→35, `3–6`→65, `7–12`→85, `13+`→100 |

- **Partial & Unavailable Metrics:** A measured `0` scores `0` and counts toward coverage. `PARTIAL` or `NOT_MEASURED` categories are excluded from the weighted average. If measured coverage is `< 100%` (and `>= 40%`), the score is marked **Provisional** with its coverage percentage. If measured coverage is `< 40%`, the overall score and difficulty band are left unavailable (`UNAVAILABLE`).
- **Difficulty Bands:** `0–29` **Beginner**, `30–54` **Intermediate**, `55–79` **Advanced**, `80–100` **Expert**.

### Deep Static Code Analysis (Java & TypeScript/TSX)

Reported as additional observations alongside the `v1.0.0` score without executing repository code or altering the scoring rubric:

- **Cyclomatic Complexity:** Uses JavaParser (Java 21 AST) for `.java` files and a comment/string-aware lexer for `.ts`/`.tsx` files. Starts at `1` per function/method and adds `+1` for each `if`, `for`, `while`, `do`, `case`, `catch`, `? :`, `&&`, and `||` outside comments and string literals.
- **Repeated Code Blocks:** Normalizes identifiers (`$ID`), string literals (`$STR`), and numbers (`$NUM`) after stripping comments, and detects non-overlapping matches of **20 or more** consecutive tokens across non-generated `.java`/`.ts`/`.tsx` files.
- **Detected Patterns:** Scans non-test Java AST annotations and types for Spring Security (`@EnableWebSecurity`, `SecurityFilterChain`, `HttpSecurity`, `@PreAuthorize`), WebSocket handlers (`@EnableWebSocket`, `WebSocketHandler`, `@MessageMapping`, `@ServerEndpoint`), and Controller/Service/Repository layers (`@RestController`/`@Controller`, `@Service`, `@Repository`/`JdbcTemplate`/`JpaRepository`).
- **Partial & Parse Failures:** Syntax/parse errors are recorded with file paths and reasons and mark the code analysis status `PARTIAL`.

### Dependency Detection

Inspects repository dependency manifests at the pinned `commitSha` without executing repository code or installing dependencies:

- **Supported Formats:**
  - **npm (`package.json`):** Extracts declared `dependencies` (`Direct · Runtime`), `devDependencies` (`Direct · Dev`), `optionalDependencies`, and `peerDependencies` with declared version ranges and source file paths.
  - **npm (`package-lock.json`):** Supports lockfile v1 (`dependencies`) and v2/v3 (`packages`), extracting resolved package versions and distinguishing direct vs. transitive and runtime vs. development dependencies when paired with `package.json`.
  - **Maven (`pom.xml`):** Parses XML `<dependencies>` (`groupId:artifactId`), resolves `${property}` placeholders from `<properties>` and `<dependencyManagement>`, and maps `<scope>test</scope>` to `Dev` (all others to `Runtime`).
- **Multi-Module & Deduplication:** Supports multi-module repositories, deduplicates resolved packages while preserving all source file evidence, and reports unresolved versions, malformed manifests, partial snapshots, and unsupported formats (e.g., `yarn.lock`, `pnpm-lock.yaml`, `build.gradle`, `requirements.txt`, `go.mod`, `Cargo.toml`).

### Dependency Vulnerability Detection (OSV)

Queries the public [OSV](https://osv.dev) batch API (`/v1/querybatch` and `/v1/vulns/{id}`) for detected **npm** and **Maven** dependencies with exact resolved versions:

- **Supported Ecosystems:** `npm` (using resolved versions from `package-lock.json`) and `Maven` (using concrete resolved `<version>` values or resolved `<properties>`/`<dependencyManagement>` versions from `pom.xml`).
- **Extracted Details:** OSV advisory ID, CVE aliases, severity (`Critical`, `High`, `Medium`, `Low`, `Unknown`), CVSS score when provided, summary/description, fixed versions, advisory reference URLs, and affected manifest/lockfile paths. Repeated advisories across multiple packages are deduplicated while preserving all affected packages and file locations.
- **Scan Limitations:**
  - Dependencies with unresolved versions (such as `package.json` ranges without `package-lock.json`, or Maven dependencies whose versions are inherited from a parent POM/BOM outside the file) are marked **not scanned** rather than guessed.
  - Unsupported ecosystems and lockfiles (e.g., `yarn.lock`, `pnpm-lock.yaml`, `build.gradle`, `requirements.txt`, `go.mod`) are not scanned.
  - OSV timeouts, rate limits (`429`), or partial responses mark the scan `PARTIAL` or `UNAVAILABLE` and distinguish scanned clean packages from unscanned packages.

### Source Code Security Scan

Performs static, rule-based security scanning on **Java**, **TypeScript/TSX**, **JavaScript/JSX**, `.properties`, `.yml`/`.yaml`, and `.env*` files from the pinned `commitSha` without executing repository code:

- **Detected Rules:**
  - `SEC-SECRET-001`: Hardcoded API keys, passwords, and access tokens (masked in all responses).
  - `SEC-ENV-001`: Committed `.env*` files containing non-placeholder sensitive values (excluding `.env.example`, `.env.sample`, `.env.template`).
  - `SEC-SQLI-001`: Potential SQL injection via string concatenation or template interpolation.
  - `SEC-TLS-001`: Insecure TLS certificate validation (`rejectUnauthorized: false`, `NoopHostnameVerifier`, empty `checkServerTrusted`).
  - `SEC-CORS-001`: Wildcard (`*`) CORS origin configurations.
  - `SEC-DEBUG-001`: Debug/stacktrace settings enabled in non-dev/production configuration files.
  - `SEC-CRYPTO-001`: Weak cryptographic algorithms (`MD5`, `SHA-1`, `DES`, `RC4`, `AES/ECB`).
  - `SEC-XSS-001`: Potentially unsafe HTML rendering (`dangerouslySetInnerHTML`, `innerHTML`, `document.write`, `eval`).
- **Safety & Limitations:** Sensitive values are masked before returning findings, comments and test/fixture paths are excluded, and common placeholders (`${...}`, `your-api-key`, `changeme`, `.env.example`) are ignored. All findings are heuristic and require human review; unsupported languages (e.g., Python, Go, Ruby) and skipped/unparsed files are reported separately.

### Security Dashboard & Dependency Risk Score (`sec-v1.0.0`)

Combines confirmed OSV dependency advisories and heuristic source code findings into a unified Security Dashboard at the inspected `commitSha`:

- **Confirmed vs. Heuristic Separation:** Confirmed OSV advisories (`ADVISORY`) and heuristic source findings (`HEURISTIC`) are counted and labelled separately. Only confirmed dependency advisories contribute to the Dependency Risk Score.
- **Vulnerable Dependency Percentage:** `unique affected scanned dependencies / successfully scanned unique dependencies × 100` (rounded to 1 decimal place; `null` when 0 dependencies are scanned).
- **Coverage Metrics:** Dependency scan coverage (`scannedPackages / totalDependencies`) and source file scan coverage (`scannedFiles / totalEligibleFiles`) are tracked and displayed independently.
- **Dependency Risk Score Formula (`0–100`, higher = greater observed risk):**
  - **Severity weights (per unique advisory ID — never double-counted):** `Critical = 25`, `High = 15`, `Medium = 7`, `Low = 2`, `Unknown = 3`.
  - **Severity component (0–70):** `min(70, sum of unique advisory weights)`.
  - **Breadth component (0–30):** `(unique affected scanned dependencies / successfully scanned dependencies) × 30`.
  - **Total score:** `min(100, round(severityComponent + breadthComponent))`.
- **Risk-Level Thresholds:** `0–19` **Low**, `20–49` **Moderate**, `50–74` **High**, `75–100` **Critical**.
- **Provisional & Unavailable Rules:**
  - If `scannedPackages == 0` (no dependencies, all unresolved, or OSV unavailable), the score is `UNAVAILABLE`.
  - If dependency scan coverage is `< 100%` or the scan status is `PARTIAL`, the score is marked **Provisional** and an incomplete scan is never presented as a complete clean scan.

### File-Level Vulnerability Report

Groups confirmed dependency advisories and heuristic source-code findings by repository-relative file path under the Security Dashboard's **Affected Files** tab:

- **Interactive File Tree:** Displays affected folders and files with highest-severity indicators and finding counts, plus search, severity/category/type filters, and sorting by highest severity or finding count.
- **Finding Details & GitHub Links:** Distinguishes dependency manifest references (`DEPENDENCY`) from exact-line source findings (`SOURCE_CODE`), preserves sanitized evidence, fixed versions, advisory links, and remediation guidance, and generates **View on GitHub** links pinned to the analyzed `commitSha`.

### AI Vulnerability Explanation & Fix Recommendations

- **Endpoint:** `POST /api/repositories/security/explain` retrieves the selected finding from the user's authorized repository analysis (`repository` + `commitSha`) and calls OpenAI Chat Completions with a strict JSON schema.
- **Structured Guidance:** Returns a simple explanation, security impact, detection reason, prioritized remediation steps, suggested code/config correction, verification checklist, and limitations/unresolved questions.
- **Safety & Limitations:**
  - Credentials, tokens, and secrets are masked before entering AI requests or logs, and repository contents are treated as untrusted data inside `<security_finding>` tags.
  - Original scanner severity and verified OSV `fixedVersions` are preserved; unverified dependency versions referenced by the model are flagged in `limitationsAndQuestions`.
  - Enforces hosted OIDC authentication and per-user daily AI request quotas, caches repeated requests per finding and commit, and provides prewritten sample explanations in offline demo mode.

### AI Security Fix Ticket Generation

Connects the Repository Security Analyzer directly to the AI Bug Assistant:

- **Endpoint:** `POST /api/repositories/security/ticket` retrieves the verified finding from the user's authorized analysis (`repository` + `commitSha`), enforces hosted authentication and daily AI quotas, and generates a structured, editable fix ticket (`title`, `problemDescription`, `securityImpact`, `recommendedRemediation`, `acceptanceCriteria`, `verificationChecklist`, and `limitationsAndNotes`).
- **Analyzer → Bug Assistant Workflow:** Clicking **Generate Fix Ticket** on any finding in **Vulnerabilities**, **Source Code Security**, or **Affected Files** populates the Bug Assistant with preserved repository/commit/severity/advisory references. Users can edit all ticket fields before exporting via **Copy Markdown**, **Download .md**, or publishing to GitHub with explicit confirmation (offline demo mode uses prewritten sample tickets with zero API calls).

### Security Comparison & Risk Trends

Extends the **Compare** page with a **Security Comparison** tab and `POST /api/repositories/security/compare` (plus optional `commitSha` support on `POST /api/repositories/inspect`):

- **Same-Repository vs. Cross-Repository:**
  - When comparing two commits of the same repository, findings are classified as **New**, **Resolved**, **Unchanged**, or **Indeterminate**. Source findings match across moved line numbers and renamed files via `(ruleId, normalizedEvidence)`, and dependency findings match by ecosystem, package, and advisory ID/aliases (attributing newly flagged existing package versions to **Advisory DB update**).
  - Unscanned or truncated findings are **never** classified as `Resolved`; they are marked `Indeterminate`.
  - When comparing two different repositories, findings are shown as **Baseline only**, **Target only**, or **Shared** without describing them as newly introduced or resolved.
- **Score Comparability & Trends:** Risk score deltas (in points) and vulnerable dependency rate deltas (in percentage points) are computed only when scoring versions and scan coverage compatibility match. When 3 or more compatible snapshots are loaded, a **Risk Trend** chart visualizes score progression across commits.

### Professional Security Report Export

Exports validated analysis results without re-running scans or making additional AI calls:

- **Endpoint:** `POST /api/repositories/report/export` generates A4 **PDF** (via Apache PDFBox with page numbers, severity bar chart, and wrapped tables) or **Markdown** reports from the user's authorized analysis and any cached AI explanations.
- **Report Types:** Supports **Complete Analysis Report**, **Security Report**, **Complexity Report**, and **Comparison Report** (when a comparison baseline is selected) via the **Export Report** dialog on the Analyzer page.
- **Safety & Offline Demo:** Sensitive values are masked before export, measured/heuristic/AI/sample sections are clearly labelled, and offline demo mode exports sample PDF and Markdown reports locally with zero API requests.

### Importing Issues

Send a JSON payload with `projectId`, `issueId`, `title`, `description`, and optional `url`. Repeated imports update existing rows instead of creating duplicates:

```bash
curl -X POST http://localhost:8080/api/issues/import \
  -H "Content-Type: application/json" \
  -d @eval/issues-dataset.json
```

### Duplicate Search Comparison

To import the synthetic dataset (`eval/issues-dataset.json`) and evaluate Top-3 duplicate recall across keyword duplicates, reworded duplicates, and unrelated/cross-project queries (`eval/duplicate-queries.json`):

```bash
node eval/compare-search.mjs --run
```

Results are saved to `eval/results/search-comparison.json` (gitignored). Toggle `SEMANTIC_SEARCH_ENABLED=false` on the backend to compare PostgreSQL full-text search against `pgvector` semantic search on the same dataset.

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

## Deploying Hosted Mode (Signed-In Live AI)

Hosted mode enables signed-in users to generate and refine live AI drafts online with per-user daily quotas stored in PostgreSQL, while keeping **Try sample** publicly usable without signing in and disabling local GitHub publishing (`/api/github/**`).

### Backend Environment Variables (e.g., Render / Railway / Fly.io)

- `APP_HOSTED_MODE=true`
- `SPRING_SECURITY_OAUTH2_RESOURCESERVER_JWT_ISSUER_URI=<your-oidc-issuer-uri>` (e.g., Auth0, Clerk, or Supabase OIDC issuer)
- `APP_HOSTED_DAILY_QUOTA=10` (per-user daily limit across `/api/bug-reports/draft` and `/api/bug-reports/refine`; returns HTTP `429` when reached)
- `APP_HOSTED_ALLOWED_ORIGINS=https://your-frontend.vercel.app`
- `OPENAI_API_KEY=<your-openai-api-key>`
- `DB_URL`, `DB_USER`, `DB_PASSWORD` (PostgreSQL connection for cross-instance quota tracking in `user_daily_quotas` and outcome counts in `ai_request_events`)
- Optional hosted duplicate search: `APP_HOSTED_DUPLICATE_SEARCH_ENABLED=true` and `APP_HOSTED_ALLOWED_PROJECTS=<comma-separated-project-ids>`

### Frontend Environment Variables (e.g., Vercel)

- `VITE_HOSTED_MODE=true`
- `VITE_API_BASE_URL=https://your-backend.example.com`
- `VITE_AUTH_AUTHORIZE_URL=<your-oidc-authorize-endpoint>`
- `VITE_AUTH_CLIENT_ID=<your-oidc-client-id>`
- `VITE_AUTH_REDIRECT_URI=https://your-frontend.vercel.app` (optional, defaults to `window.location.origin`)
- `VITE_HOSTED_DUPLICATE_SEARCH_ENABLED=true` (optional, if hosted duplicate search is enabled on the backend)

To build the hosted frontend bundle locally:

```bash
cd frontend
npm run build:hosted
```

## Security, Performance & Release Readiness

### Performance Optimizations

- **Versioned Snapshot Analysis Cache (`GitHubRepositoryInspectService`):** Caches completed repository inspection responses by `(canonicalRepo, commitSha, ComplexityScoringService.SCORING_VERSION, SecurityDashboardService.SCORING_VERSION, SecurityCodeScanner.SCANNER_VERSION)` for `OSV_CACHE_TTL_SECONDS` (default `1800` seconds), avoiding repeated tree fetches and re-analysis on identical commit snapshots.
- **Bounded Concurrent GitHub File Reads (`GITHUB_READ_CONCURRENCY`):** Reads eligible repository files concurrently with a bounded thread pool (default `4`, capped at `6`) while preserving `MAX_FILES_TO_READ` (`60`), `MAX_TOTAL_BYTES` (`1,000,000`), and `MAX_ANALYSIS_DURATION_MS` (`10,000`). In the 6-file delayed-fetch unit benchmark (`GitHubRepositoryInspectServiceTest`), `readConcurrency=4` reduced latency from `387 ms` (sequential `readConcurrency=1`) to `128 ms`.
- **OSV Batching & Advisory Cache (`VulnerabilityScannerService`):** Queries resolved dependencies in batches via `/v1/querybatch` and caches per-package and per-advisory results for `OSV_CACHE_TTL_SECONDS`.

### Security & Privacy Guardrails

- Repository code and dependencies are never executed or installed during analysis.
- Static security findings sanitize secret/token values before returning API responses, exporting Markdown/PDF reports, or sending context to OpenAI.
- Production dependency audit (`cd frontend && npm audit --omit=dev`) reports `0 vulnerabilities`, and no `.env` or private key files are tracked in Git.

### CI/CD Verification

GitHub Actions (`.github/workflows/ci.yml`) validates:
- **Frontend:** `npm test`, `npm run build`, `npm run build:demo`, and `npm run build:hosted`
- **Backend:** `./mvnw --batch-mode verify`
