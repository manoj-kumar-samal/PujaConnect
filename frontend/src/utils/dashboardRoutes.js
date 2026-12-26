export const DASHBOARD_ROLES = Object.freeze([
  "ADMIN",
  "TREASURER",
  "SECRETARY",
  "MEMBER"
]);

const DASHBOARD_ROUTES = Object.freeze({
  ADMIN: "/dashboard",
  TREASURER: "/dashboard",
  SECRETARY: "/dashboard",
  MEMBER: "/dashboard"
});

export function getDashboardRoute(role) {
  return DASHBOARD_ROUTES[role] || null;
}
