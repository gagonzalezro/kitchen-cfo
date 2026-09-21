// src/lib/permissions.ts
// Kitchen CFO AI-v2 — Role-Permission Matrix
// Defines what each role can do. Pure TS, no I/O.

export type Role = "FOUNDER_ADMIN" | "OWNER" | "CHEF";

export type Permission =
  | "reports:generate"
  | "reports:send"
  | "reports:view"
  | "purchases:write"
  | "purchases:delete"
  | "sales:write"
  | "sales:delete"
  | "ingredients:write"
  | "recipes:write"
  | "suppliers:write"
  | "pos-items:write"
  | "prep:write"
  | "bookings:read"
  | "bookings:write"
  | "settings:write"
  | "admin:all";

// Prep V1 intentionally uses a single prep:write permission for chef/admin flows.
// Route-level role split for prep configuration is V2 debt unless the app grows
// a broader RBAC helper pattern.
const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  FOUNDER_ADMIN: [
    "reports:generate",
    "reports:send",
    "reports:view",
    "purchases:write",
    "purchases:delete",
    "sales:write",
    "sales:delete",
    "ingredients:write",
    "recipes:write",
    "suppliers:write",
    "pos-items:write",
    "prep:write",
    "bookings:read",
    "bookings:write",
    "settings:write",
    "admin:all",
  ],
  OWNER: [
    "reports:generate",
    "reports:send",
    "reports:view",
    "purchases:write",
    "purchases:delete",
    "sales:write",
    "sales:delete",
    "ingredients:write",
    "recipes:write",
    "suppliers:write",
    "pos-items:write",
    "prep:write",
    "bookings:read",
    "bookings:write",
    "settings:write",
  ],
  CHEF: [
    "reports:view",
    "purchases:write",
    "sales:write",
    "recipes:write",
    "prep:write",
    "bookings:read",
    "bookings:write",
  ],
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

/** Returns the permissions for a role (for display/debug). */
export function permissionsForRole(role: Role): Permission[] {
  return ROLE_PERMISSIONS[role] ?? [];
}
