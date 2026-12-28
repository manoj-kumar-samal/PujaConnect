const loggedErrors = new WeakSet();

export function safeVerificationErrorCode(error) {
  const code = error?.code;
  if (typeof code === "number") return code;
  if (typeof code === "string" && /^[A-Z0-9_-]{1,64}$/i.test(code)) return code;
  return null;
}

function duplicateKeyDetails(error) {
  if (error?.code !== 11000) return null;
  const keyPatternFields = error.keyPattern && typeof error.keyPattern === "object"
    ? Object.keys(error.keyPattern)
      .filter((field) => /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/.test(field))
      .sort()
    : [];
  const messageIndex = typeof error.message === "string"
    ? error.message.match(/\bindex:\s+([^\s]+)\s+dup key:/)?.[1]
    : null;
  const candidate = typeof error.index === "string" ? error.index : messageIndex;
  const indexName = typeof candidate === "string" && /^[A-Za-z0-9_$.-]{1,128}$/.test(candidate)
    ? candidate
    : null;
  return { keyPatternFields, indexName };
}

function logStage(correlationId, stage, outcome, error) {
  const entry = { correlationId, stage, outcome };
  if (error) {
    entry.errorClass = error?.constructor?.name || "Error";
    entry.errorCode = safeVerificationErrorCode(error);
    const duplicateDetails = duplicateKeyDetails(error);
    if (duplicateDetails) Object.assign(entry, duplicateDetails);
    if (!error.statusCode || error.statusCode >= 500) {
      const stackFrames = typeof error.stack === "string"
        ? error.stack.split("\n").slice(1).join("\n")
        : "";
      if (stackFrames) entry.stack = stackFrames;
    }
    if (typeof error === "object" && error !== null) loggedErrors.add(error);
    console.error(JSON.stringify(entry));
    return;
  }
  console.info(JSON.stringify(entry));
}

export async function withVerificationStage(correlationId, stage, operation) {
  try {
    const result = await operation();
    logStage(correlationId, stage, "success");
    return result;
  } catch (error) {
    logStage(correlationId, stage, error?.statusCode && error.statusCode < 500 ? "rejected" : "error", error);
    throw error;
  }
}

export function wasVerificationErrorLogged(error) {
  return typeof error === "object" && error !== null && loggedErrors.has(error);
}
