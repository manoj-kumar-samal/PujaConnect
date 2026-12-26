export const ROLE_PERMISSIONS = {
  ADMIN: "*",
  TREASURER: [
    "announcements.view",
    "donations.view", "donations.create", "donations.manage", "donations.verify",
    "members.view",
    "gallery.view", "gallery.upload",
    "events.view",
    "vendors.view", "vendors.manage",
    "expenses.view", "expenses.manage", "expenses.approve_limited",
    "expenseCategories.view", "expenseCategories.manage",
    "reports.financial.view", "reports.financial.export",
    "tasks.view", "tasks.status"
  ],
  SECRETARY: [
    "members.view", "members.manage",
    "donations.view",
    "expenses.view",
    "gallery.view", "gallery.upload", "gallery.moderate",
    "events.view", "events.manage",
    "announcements.view", "announcements.manage",
    "tasks.view", "tasks.manage",
    "committee.view"
  ],
  MEMBER: [
    "announcements.view",
    "events.view",
    "members.view",
    "gallery.view", "gallery.upload",
    "profile.view", "profile.update",
    "committee.view",
    "responsibilities.view",
    "tasks.view"
  ]
};

export function hasPermission(role, permission) {
  if (ROLE_PERMISSIONS[role] === "*") return true;
  return Array.isArray(ROLE_PERMISSIONS[role]) && ROLE_PERMISSIONS[role].includes(permission);
}
