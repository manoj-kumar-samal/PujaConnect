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

  res.status(statusCode).json({
    success: false,
    message: isProduction && statusCode === 500 ? "Internal server error" : error.message,
    ...(["EMAIL_PROVIDER_DISABLED", "EMAIL_DELIVERY_FAILED"].includes(error.code) ? { code: error.code } : {}),
    ...(error.details ? { details: error.details } : {}),
    ...(!isProduction && error.stack ? { stack: error.stack } : {})
  });
}
