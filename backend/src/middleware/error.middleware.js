import {
  safeVerificationErrorCode,
  wasVerificationErrorLogged
} from "../utils/verificationDiagnostics.js";

export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: "Route not found",
    path: req.originalUrl
  });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  const statusCode = error.statusCode || 500;
  const isProduction = process.env.NODE_ENV === "production";
  const isOtpVerificationRequest = Boolean(req.correlationId);
  const isSafeOtpServerError = isOtpVerificationRequest && statusCode >= 500;

  if (req.correlationId && statusCode >= 500 && !wasVerificationErrorLogged(error)) {
    const entry = {
      correlationId: req.correlationId,
      stage: "request.error",
      outcome: "error",
      errorClass: error?.constructor?.name || "Error",
      errorCode: safeVerificationErrorCode(error)
    };
    const stackFrames = typeof error.stack === "string" ? error.stack.split("\n").slice(1).join("\n") : "";
    if (stackFrames) entry.stack = stackFrames;
    console.error(JSON.stringify(entry));
  }

  res.status(statusCode).json({
    success: false,
    message: isSafeOtpServerError || (isProduction && statusCode === 500)
      ? "Internal server error"
      : error.message,
    ...(!isSafeOtpServerError && ["EMAIL_PROVIDER_DISABLED", "EMAIL_DELIVERY_FAILED"].includes(error.code)
      ? { code: error.code }
      : {}),
    ...(!isSafeOtpServerError && error.details ? { details: error.details } : {}),
    ...(!isProduction && !isOtpVerificationRequest && error.stack ? { stack: error.stack } : {})
  });
}
