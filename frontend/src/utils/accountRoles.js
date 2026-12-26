export function getRoleOptions(role) {
  if (role === "MEMBER" || role === "TREASURER" || role === "SECRETARY") {
    return ["MEMBER", "TREASURER", "SECRETARY"];
  }
  return ["ADMIN"];
}

export function canChangeRole(fromRole, toRole) {
  if (fromRole === toRole) return true;
  if (["MEMBER", "TREASURER", "SECRETARY"].includes(fromRole)) {
    return ["MEMBER", "TREASURER", "SECRETARY"].includes(toRole);
  }
  return false;
}
