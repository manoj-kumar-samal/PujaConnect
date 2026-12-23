export const ROLE_PERMISSIONS = {
  ADMIN: "*",
  TREASURER: ["donations.view", "donations.manage", "donations.verify", "expenses.view", "expenses.manage", "expenses.approve_limited", "reports.financial.view", "reports.financial.export"],
  SECRETARY: ["members.view", "members.manage", "events.view", "events.manage", "announcements.view", "announcements.manage", "tasks.view", "tasks.manage", "volunteers.assign", "committee.view"],
  MEMBER: ["profile.view", "profile.update", "committee.view", "responsibilities.view"],
  VOLUNTEER: ["profile.view", "tasks.own.view", "tasks.own.update"]
};

export function hasPermission(role, permission) {
  if (!role) return false;
  if (ROLE_PERMISSIONS[role] === "*") return true;
  return Boolean(ROLE_PERMISSIONS[role]?.includes(permission));
}
