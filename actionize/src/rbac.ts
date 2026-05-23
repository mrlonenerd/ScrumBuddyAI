import { Request, Response, NextFunction } from "express";

export type Permission =
  | "users.manage"
  | "users.view_all"
  | "teams.create"
  | "tasks.assign"
  | "tasks.view_all"
  | "tasks.view_own"
  | "tasks.update_status"
  | "reports.generate"
  | "trello.export"
  | "jira.export"
  | "integrations.manage"
  | "settings.system"
  | "analytics.view"
  | "access_requests.manage";

const PERMISSION_MATRIX: Record<string, Permission[]> = {
  ADMIN: [
    "users.manage",
    "users.view_all",
    "teams.create",
    "tasks.assign",
    "tasks.view_all",
    "tasks.view_own",
    "tasks.update_status",
    "reports.generate",
    "trello.export",
    "jira.export",
    "integrations.manage",
    "settings.system",
    "analytics.view",
    "access_requests.manage",
  ],
  TEAM_LEAD: [
    "users.view_all",
    "teams.create",
    "tasks.assign",
    "tasks.view_all",
    "tasks.view_own",
    "tasks.update_status",
    "reports.generate",
    "trello.export",
    "jira.export",
    "analytics.view",
  ],
  MANAGER: [
    "tasks.assign",
    "tasks.view_all",
    "tasks.view_own",
    "tasks.update_status",
    "reports.generate",
    "trello.export",
    "jira.export",
    "analytics.view",
  ],
  "Backend Developer": [
    "tasks.view_own",
    "tasks.update_status",
    "trello.export",
    "jira.export",
  ],
  "Frontend Developer": [
    "tasks.view_own",
    "tasks.update_status",
    "trello.export",
    "jira.export",
  ],
  "DevOps Engineer": [
    "tasks.view_own",
    "tasks.update_status",
    "trello.export",
    "jira.export",
  ],
  "Product Manager": [
    "tasks.view_all",
    "tasks.view_own",
    "tasks.update_status",
    "reports.generate",
    "trello.export",
    "jira.export",
  ],
  "Team Member": ["tasks.view_own", "tasks.update_status"],
};

export function hasPermission(role: string, permission: Permission): boolean {
  const permissions = PERMISSION_MATRIX[role];
  if (!permissions) return false;
  return permissions.includes(permission);
}

export function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }

    if (!hasPermission(req.user.role, permission)) {
      res.status(403).json({
        error: `Insufficient permissions. Required: ${permission}`,
        yourRole: req.user.role,
        availablePermissions: PERMISSION_MATRIX[req.user.role] || [],
      });
      return;
    }

    next();
  };
}

export function getAvailablePermissions(role: string): Permission[] {
  return PERMISSION_MATRIX[role] || [];
}
