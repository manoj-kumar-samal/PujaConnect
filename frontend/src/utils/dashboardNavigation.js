const ROLE_NAVIGATION = Object.freeze({
  ADMIN: [
    ["Dashboard", "/dashboard"],
    ["My Donations", "/dashboard/my-donations"],
    ["Members", "/dashboard/members"],
    ["User Management", "/dashboard/users"],
    ["Donations", "/dashboard/donations"],
    ["Bank Accounts", "/dashboard/bank-accounts"],
    ["UPI Settings", "/dashboard/upi-settings"],
    ["Expenses", "/dashboard/expenses"],
    ["Financial Reports", "/dashboard/reports/financial"],
    ["Events", "/dashboard/events"],
    ["Announcements", "/dashboard/announcements"],
    ["Tasks", "/dashboard/tasks"],
    ["Gallery", "/dashboard/gallery"],
    ["Settings", "/dashboard/settings"]
  ],
  TREASURER: [
    ["Dashboard", "/dashboard"],
    ["My Donations", "/dashboard/my-donations"],
    ["Members", "/dashboard/members"],
    ["Donations", "/dashboard/donations"],
    ["UPI Verification", "/dashboard/donations?tab=upi"],
    ["Expenses", "/dashboard/expenses"],
    ["Financial Reports", "/dashboard/reports/financial"],
    ["Events", "/dashboard/events"],
    ["Announcements", "/dashboard/announcements"],
    ["Tasks", "/dashboard/tasks"],
    ["Gallery", "/dashboard/gallery"],
    ["Settings", "/dashboard/settings"]
  ],
  SECRETARY: [
    ["Dashboard", "/dashboard"],
    ["My Donations", "/dashboard/my-donations"],
    ["Members", "/dashboard/members"],
    ["Events", "/dashboard/events"],
    ["Announcements", "/dashboard/announcements"],
    ["Tasks", "/dashboard/tasks"],
    ["Gallery", "/dashboard/gallery"],
    ["Settings", "/dashboard/settings"]
  ],
  MEMBER: [
    ["Dashboard", "/dashboard"],
    ["My Donations", "/dashboard/my-donations"],
    ["My Profile", "/dashboard/members"],
    ["My Tasks", "/dashboard/my-tasks"],
    ["Announcements", "/dashboard/announcements"],
    ["Events", "/dashboard/events"],
    ["Gallery", "/dashboard/gallery"],
    ["Settings", "/dashboard/settings"]
  ]
});

export function getDashboardNavigation(user) {
  const seenLabels = new Set();
  const seenHrefs = new Set();
  return (ROLE_NAVIGATION[user?.role] || []).reduce((items, [label, href]) => {
    if (seenLabels.has(label) || seenHrefs.has(href)) return items;
    seenLabels.add(label);
    seenHrefs.add(href);
    items.push({ label, href });
    return items;
  }, []);
}
