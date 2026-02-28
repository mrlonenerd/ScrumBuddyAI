# Actionize — Example Frontend Fetch Calls

These examples show how to call the Actionize backend from any JS/TS frontend.
The Lovable frontend (`actionize-instant-execute`) already uses these via `src/services/api.ts`.

---

## 1. GET /users — Fetch User Master

```js
const res = await fetch("http://localhost:3001/users");
const { users } = await res.json();
console.log(users);
// [
//   { id: "u1", name: "Rahul", role: "Backend Developer", responsibilities: [...] },
//   ...
// ]
```

---

## 2. POST /process-transcript — Analyze Meeting Transcript

```js
const res = await fetch("http://localhost:3001/process-transcript", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    transcript: `
      Rahul: I finished the authentication API. Still blocked on DB migrations.
      Priya: The login UI is done. Working on the dashboard components now.
      Arun: Deployment pipeline is set. Need infra access from admin.
      Meena: Sprint review is scheduled. We need to finalize the roadmap by Friday.
    `,
    participants: ["Rahul", "Priya", "Arun", "Meena"],
  }),
});

const data = await res.json();
// {
//   updates: [{ participant, update }, ...],
//   blockers: [{ participant, blocker }, ...],
//   tasks: [
//     {
//       title, description,
//       assigneeId, assigneeName, assigneeRole,
//       dueDate, priority
//     }, ...
//   ],
//   managerReport: { summary, totalTasks, totalBlockers }
// }
```

---

## 3. POST /send-to-trello — Create Trello Cards

```js
const res = await fetch("http://localhost:3001/send-to-trello", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    tasks: [
      {
        title: "Fix CI/CD pipeline",
        description: "Pipeline failing on staging. Investigate GitHub Actions logs.",
        assigneeId: "u3",
        assigneeName: "Arun",
        assigneeRole: "DevOps Engineer",
        dueDate: "2026-03-01",
        priority: "high",
      },
    ],
  }),
});

const { created, failed } = await res.json();
// created: [{ id, name, shortUrl }, ...]
// failed:  [{ title, error }, ...]
```

---

## 4. GET /health — Health Check

```js
const res = await fetch("http://localhost:3001/health");
const { status, timestamp } = await res.json();
// { status: "ok", service: "Actionize", timestamp: "2026-02-28T..." }
```
