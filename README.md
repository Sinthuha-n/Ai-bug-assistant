# Planora AI Bug Report Assistant

Turns rough bug reports into editable issue drafts and asks for missing details.

> **Milestone 1 scope:** Uses a fixed mock draft response from the Spring Boot backend. AI integration, persistence, and Planora integration come in later milestones.

## Prerequisites

- **Java 21** (for the Spring Boot backend; Maven Wrapper is included in `backend/`)
- **Node.js 18+** and **npm** (for the React + Vite frontend)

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

## Sample Bug Report

Paste this into the **Rough Bug Report** textarea and click **Generate Draft**:

```text
Moved a task to In Progress on the Kanban board, refreshed the page, and it jumped back to To Do.
```

## API Endpoint (Milestone 1)

- `POST /api/bug-reports/draft`
  - Request body: `{"reportText": "..."}`
  - Returns `400 Bad Request` when `reportText` is missing or whitespace-only.
  - Returns `200 OK` with a fixed sample draft JSON for valid input.
