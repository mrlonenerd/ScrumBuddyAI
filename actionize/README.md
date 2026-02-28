# Actionize — Backend

> AI-powered meeting execution engine. Converts raw meeting transcripts into structured tasks, assigns them to team members, persists everything to PostgreSQL, and exports to Trello.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 18+ |
| Framework | Express |
| Language | TypeScript |
| Database | PostgreSQL (Render) |
| AI | OpenRouter API (nvidia/nemotron-nano-9b-v2:free) |
| HTTP Client | Axios |
| Task Board | Trello API |

---

## Project Structure

```
src/
├── index.ts          # App entry — boots DB, runs migrations, starts server
├── db.ts             # pg Pool (Render PostgreSQL + SSL)
├── migrate.ts        # Creates tables + seeds default users on startup
├── types.ts          # All TypeScript interfaces
├── llm.ts            # OpenRouter API integration
├── assignTasks.ts    # Deterministic role-based task assignment
└── routes/
    ├── users.ts      # GET / POST / PUT / DELETE /users
    ├── transcript.ts # POST /process-transcript
    ├── trello.ts     # POST /send-to-trello
    └── meetings.ts   # GET /meetings, GET /meetings/:id/tasks
```

---

## Database Schema

```sql
users     — Team members with roles and responsibilities
meetings  — Each transcript processed = one meeting record
tasks     — Tasks extracted per meeting, linked to assignee + Trello card
```

Auto-created on first startup via `src/migrate.ts` (idempotent — safe to restart).

---

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Health check |
| GET | `/users` | List all team members |
| POST | `/users` | Add a team member |
| PUT | `/users/:id` | Update a team member |
| DELETE | `/users/:id` | Remove a team member |
| POST | `/process-transcript` | Analyze transcript with AI, save to DB |
| POST | `/send-to-trello` | Create Trello cards, save card IDs to DB |
| GET | `/meetings` | List all past meetings |
| GET | `/meetings/:id/tasks` | Tasks for a meeting + live Trello status |

### POST `/process-transcript`

**Request:**
```json
{
  "transcript": "Rahul: Finished the auth API. Blocked on DB migration...",
  "participants": ["Rahul", "Priya", "Arun", "Meena"]
}
```

**Response:**
```json
{
  "meetingId": "uuid",
  "updates": [{ "participant": "Rahul", "update": "Finished auth API" }],
  "blockers": [{ "participant": "Rahul", "blocker": "DB migration pending" }],
  "tasks": [{
    "title": "Complete DB Migration",
    "description": "Run migration scripts on staging",
    "assigneeId": "uuid",
    "assigneeName": "Rahul",
    "assigneeRole": "Backend Developer",
    "dueDate": "2026-03-07",
    "priority": "high"
  }],
  "managerReport": {
    "summary": "Team made solid progress. One blocker identified.",
    "totalTasks": 1,
    "totalBlockers": 1
  }
}
```

### POST `/send-to-trello`

**Request:**
```json
{
  "meetingId": "uuid",
  "tasks": [{ "title": "...", "assigneeName": "Rahul", ... }]
}
```

---

## Task Assignment Logic

Tasks are assigned **deterministically** — no randomness:

1. **Role match** → +10 pts if `suggestedRole` matches a user's role
2. **Keyword match** → +2 pts per responsibility keyword found in task title/description
3. **Tiebreak** → first user in DB (by `created_at`) wins

This makes every assignment explainable and auditable.

---

## Setup & Running Locally

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
```bash
cp .env.example .env
```

Edit `.env`:
```env
DATABASE_URL=postgresql://user:password@host/dbname
OPENROUTER_API_KEY=sk-or-v1-...
TRELLO_API_KEY=...
TRELLO_TOKEN=...
TRELLO_LIST_ID=...
PORT=3001
```

### 3. Run in development
```bash
npm run dev
```

Server starts at **http://localhost:3001**. Database tables are created automatically on first boot.

### 4. Build for production
```bash
npm run build
npm start
```

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `OPENROUTER_API_KEY` | Yes | OpenRouter API key |
| `TRELLO_API_KEY` | No* | Trello API key |
| `TRELLO_TOKEN` | No* | Trello OAuth token |
| `TRELLO_LIST_ID` | No* | Target Trello list ID |
| `PORT` | No | Server port (default: 3001) |

*Required only for Trello export feature.

---

## Getting Trello Credentials

1. **API Key + Secret**: https://trello.com/app-key
2. **Token**: `https://trello.com/1/authorize?key=YOUR_KEY&name=Actionize&expiration=never&response_type=token&scope=read,write`
3. **List ID**: Open board URL → add `.json` → find `"lists"` → copy the `"id"` of your target list
