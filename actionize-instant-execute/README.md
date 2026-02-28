# Actionize — Frontend

> React frontend for the Actionize AI Meeting Execution Assistant. Paste a meeting transcript, get structured tasks with auto-assigned team members, export to Trello in one click, and manage your team from a dedicated UI.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | React 18 + TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| UI Components | Shadcn/ui (Radix UI) |
| Data Fetching | TanStack React Query v5 |
| Routing | React Router v6 |
| Notifications | Sonner |

---

## Pages

| Route | Page | Description |
|---|---|---|
| `/` | Home | Paste transcript → AI processes → view tasks, blockers, updates |
| `/users` | Team Members | Add / edit / delete team members and their responsibilities |
| `/dashboard` | Manager Dashboard | All past meetings with tasks and live Trello status |

---

## Project Structure

```
src/
├── pages/
│   ├── Index.tsx          # Main transcript input + output view
│   ├── Users.tsx          # Team member CRUD management
│   └── Dashboard.tsx      # Manager dashboard with meeting history
├── components/
│   ├── Header.tsx         # Navigation bar
│   ├── TranscriptInput.tsx
│   ├── OutputDashboard.tsx
│   ├── TasksPanel.tsx
│   ├── BlockersPanel.tsx
│   ├── ParticipantUpdates.tsx
│   ├── ManagerReport.tsx
│   └── ui/                # Shadcn component library
├── services/
│   └── api.ts             # All backend API calls + response adapters
├── data/
│   └── mockData.ts        # TypeScript interfaces
└── App.tsx                # Router setup + React Query provider
```

---

## Features

### Home (`/`)
- Paste or upload (`.txt`) a meeting transcript
- AI extracts: participant updates, blockers, action items
- Tasks are auto-assigned to the best-matched team member
- One-click **Send to Trello** — creates cards in your board

### Team Members (`/users`)
- Full CRUD: add, edit, delete team members
- Each user has a **role** and **responsibilities** (keywords used for task auto-assignment)
- Changes take effect immediately for future transcript processing

### Manager Dashboard (`/dashboard`)
- Lists all processed meetings (newest first)
- Expand any meeting to see its tasks
- **Live Trello status** per task: `To Do` / `Doing` / `Done` / `Not in Trello`
- Task titles link directly to their Trello cards

---

## Setup & Running Locally

### Prerequisites
- Node.js 18+
- Actionize backend running on `http://localhost:3001`

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
```bash
cp .env.example .env
```

`.env` content:
```env
VITE_API_URL=http://localhost:3001
```

### 3. Run development server
```bash
npm run dev
```

Frontend starts at **http://localhost:8080**

### 4. Build for production
```bash
npm run build
```

---

## Environment Variables

| Variable | Description |
|---|---|
| `VITE_API_URL` | Backend base URL (default: `http://localhost:3001`) |

---

## Running Both Services

```bash
# Terminal 1 — Backend
cd ../actionize
npm run dev       # → http://localhost:3001

# Terminal 2 — Frontend
cd actionize-instant-execute
npm run dev       # → http://localhost:8080
```
