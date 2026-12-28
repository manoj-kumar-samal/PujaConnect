const loggedErrors = new WeakSet();

export function safeVerificationErrorCode(error) {
  const code = error?.code;
  if (typeof code === "number") return code;
  if (typeof code === "string" && /^[A-Z0-9_-]{1,64}$/i.test(code)) return code;
  return null;
}

function logStage(correlationId, stage, outcome, error) {
  const entry = { correlationId, stage, outcome };
  if (error) {
    entry.errorClass = error?.constructor?.name || "Error";
    entry.errorCode = safeVerificationErrorCode(error);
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
