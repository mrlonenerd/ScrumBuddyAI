# Actionize — AI Meeting Execution Assistant

> Turn raw meeting transcripts into structured tasks, auto-assign them to team members, push to Trello, and track everything in a manager dashboard — powered by AI.

---

## What is Actionize?

Actionize listens to your scrum standups and sprint meetings, then automatically:

- Extracts **participant updates** and **blockers**
- Generates **action items** with priorities and due dates
- **Auto-assigns tasks** to the right team member based on their role and responsibilities
- **Creates Trello cards** in one click
- Persists everything to a **PostgreSQL database**
- Shows a **Manager Dashboard** with live Trello card status per task

---

## Monorepo Structure

```
actionize_backend/
├── actionize/                    ← Backend (Node.js · Express · TypeScript)
│   ├── src/
│   │   ├── index.ts              # App entry point
│   │   ├── db.ts                 # PostgreSQL connection (Render)
│   │   ├── migrate.ts            # Auto table creation + seed on startup
│   │   ├── llm.ts                # OpenRouter AI integration
│   │   ├── assignTasks.ts        # Deterministic role-based assignment
│   │   ├── types.ts              # Shared TypeScript interfaces
│   │   └── routes/
│   │       ├── users.ts          # GET / POST / PUT / DELETE /users
│   │       ├── transcript.ts     # POST /process-transcript
│   │       ├── trello.ts         # POST /send-to-trello
│   │       └── meetings.ts       # GET /meetings + /meetings/:id/tasks
│   ├── .env.example
│   └── README.md
│
└── actionize-instant-execute/    ← Frontend (React · Vite · Tailwind · Shadcn)
    ├── src/
    │   ├── pages/
    │   │   ├── Index.tsx         # Transcript input + AI output
    │   │   ├── Users.tsx         # Team member CRUD
    │   │   └── Dashboard.tsx     # Manager dashboard
    │   ├── components/
    │   │   ├── Header.tsx        # Navigation
    │   │   ├── OutputDashboard.tsx
    │   │   ├── TasksPanel.tsx
    │   │   ├── BlockersPanel.tsx
    │   │   ├── ParticipantUpdates.tsx
    │   │   └── ManagerReport.tsx
    │   └── services/
    │       └── api.ts            # All backend API calls + adapters
    ├── .env.example
    └── README.md
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Node.js · Express · TypeScript |
| Frontend | React 18 · Vite · Tailwind CSS · Shadcn/ui |
| Database | PostgreSQL (Render) |
| AI / LLM | OpenRouter — `nvidia/nemotron-nano-9b-v2:free` |
| Task Board | Trello API |
| Data Fetching | TanStack React Query v5 |
| HTTP Client | Axios |

---

## Features

### Home — Transcript Processing
Paste any meeting transcript and hit **Generate Tasks**. The AI extracts:
- Per-participant status updates
- Blockers with reporter names
- Action items with title, description, priority, due date
- Executive summary for the manager

Tasks are instantly assigned to the best-matching team member using a keyword scoring algorithm.

### Users — Team Management (`/users`)
Add, edit, or remove team members directly from the UI. Each member has:
- **Name** — must match how they are addressed in transcripts
- **Role** — e.g. Backend Developer, DevOps Engineer
- **Responsibilities** — keywords used for auto-assignment (e.g. `API, Database, Node`)

### Manager Dashboard (`/dashboard`)
Collapsible view of every processed meeting showing:
- Date, participants, task count, blocker count, AI summary
- Per-task: title, assignee, due date, priority, **live Trello status**
- Task titles link directly to their Trello cards

### Trello Export
After processing, click **Send Tasks to Trello** to create cards in your board. Each card includes assignee name, role, priority, and due date. Card IDs are saved to the DB so the dashboard can show live status.

---

## Task Assignment Algorithm

```
For each extracted task:
  For each team member:
    score = 0
    if user.role matches task.suggestedRole  → +10 pts
    for each responsibility keyword in task  → +2 pts each
  Assign to highest-scoring user (tiebreak: earliest created_at)
```

Fully deterministic — every assignment is explainable.

---

## Database Schema

```sql
users     — id, name, role, responsibilities[], created_at
meetings  — id, transcript, participants[], summary, total_tasks, total_blockers, created_at
tasks     — id, meeting_id, title, description, assignee_id, assignee_name,
            assignee_role, due_date, priority, trello_card_id, trello_card_url, created_at
```

Tables are created automatically on first backend startup.

---

## API Reference

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Health check |
| GET | `/users` | List team members |
| POST | `/users` | Add team member |
| PUT | `/users/:id` | Update team member |
| DELETE | `/users/:id` | Remove team member |
| POST | `/process-transcript` | Analyze transcript, save meeting + tasks |
| POST | `/send-to-trello` | Create Trello cards, save card IDs |
| GET | `/meetings` | List all past meetings |
| GET | `/meetings/:id/tasks` | Tasks + live Trello status for a meeting |

---

## Running Locally

### Prerequisites
- Node.js 18+
- PostgreSQL database (local or hosted)
- OpenRouter API key — [openrouter.ai](https://openrouter.ai)
- Trello API key + token (optional, for card export)

### 1. Clone the repo
```bash
git clone https://github.com/mrlonenerd/actionize_backend.git
cd actionize_backend
```

### 2. Start the Backend
```bash
cd actionize
npm install
cp .env.example .env   # fill in your credentials
npm run dev            # → http://localhost:3001
```

### 3. Start the Frontend
```bash
cd actionize-instant-execute
npm install
cp .env.example .env   # set VITE_API_URL=http://localhost:3001
npm run dev            # → http://localhost:8080
```

---

## Environment Variables

### Backend (`actionize/.env`)

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `OPENROUTER_API_KEY` | Yes | OpenRouter API key |
| `TRELLO_API_KEY` | No* | From trello.com/app-key |
| `TRELLO_TOKEN` | No* | OAuth token generated from your API key |
| `TRELLO_LIST_ID` | No* | Target list ID in your Trello board |
| `PORT` | No | Server port (default: `3001`) |

### Frontend (`actionize-instant-execute/.env`)

| Variable | Description |
|---|---|
| `VITE_API_URL` | Backend URL (default: `http://localhost:3001`) |

*Required only for Trello export.

---

## Getting Trello Credentials

1. **API Key** → https://trello.com/app-key
2. **Token** → visit this URL in your browser (replace `YOUR_KEY`):
   ```
   https://trello.com/1/authorize?key=YOUR_KEY&name=Actionize&expiration=never&response_type=token&scope=read,write
   ```
3. **List ID** → open your Trello board URL + `.json`, search for `"lists"`, copy the `"id"` of the target list
