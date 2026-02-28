import { User } from "./types";

// ─── In-Memory User Master ────────────────────────────────────────────────────
// Add or edit team members here. No database required.

export const userMaster: User[] = [
  {
    id: "u1",
    name: "Rahul",
    role: "Backend Developer",
    responsibilities: ["API", "Database", "Server", "backend", "REST", "Node"],
  },
  {
    id: "u2",
    name: "Priya",
    role: "Frontend Developer",
    responsibilities: ["UI", "React", "Frontend", "CSS", "design", "component"],
  },
  {
    id: "u3",
    name: "Arun",
    role: "DevOps Engineer",
    responsibilities: [
      "Deployment",
      "Infrastructure",
      "CI/CD",
      "Docker",
      "pipeline",
      "cloud",
    ],
  },
  {
    id: "u4",
    name: "Meena",
    role: "Product Manager",
    responsibilities: [
      "Planning",
      "Coordination",
      "Reporting",
      "roadmap",
      "stakeholder",
      "sprint",
    ],
  },
];
