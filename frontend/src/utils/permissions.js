export function hasPermission(permissions, permission) {
  if (!Array.isArray(permissions)) return false;
  if (permissions.includes("*")) return true;
  return permissions.includes(permission);
}
