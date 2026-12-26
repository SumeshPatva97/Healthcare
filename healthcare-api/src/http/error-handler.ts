import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { AppError } from "../lib/errors.js";

export const notFound: RequestHandler = () => {
  throw new AppError("NOT_FOUND", "We could not find what you asked for.");
};

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) {
    const fields = error.issues.map(({ path, message }) => ({ path: path.join("."), message }));
    return new AppError("VALIDATION_FAILED", "Some details need correcting.", fields);
  }
  // Errors raised by Express while reading the request.
  const { type, status } = (error ?? {}) as { type?: unknown; status?: unknown };
  if (type === "entity.too.large") return new AppError("PAYLOAD_TOO_LARGE", "The request is too big.");
  if (type === "entity.parse.failed") return new AppError("MALFORMED_REQUEST", "The request is not valid JSON.");
  if (typeof status === "number" && status >= 400 && status < 500) return new AppError("MALFORMED_REQUEST", "The request could not be read.");
  return new AppError("INTERNAL_ERROR", "Something went wrong. Please try again.");
}

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  const appError = toAppError(error);
  if (appError.status >= 500) req.log.error({ err: error }, "Request failed");

  res.status(appError.status).json({
    error: {
      code: appError.code,
      message: appError.message,
      requestId: String(req.id),
      ...(appError.fields && { fields: appError.fields }),
    },
  });
};
