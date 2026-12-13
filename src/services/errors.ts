/**
 * Base application error carrying an HTTP status code and machine-readable code.
 */
export class ServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class ValidationError extends ServiceError {
  constructor(message: string) {
    super(message, 400, "VALIDATION_ERROR");
  }
}

export class UnauthorizedError extends ServiceError {
  constructor(message = "Access refused: invalid or missing token") {
    super(message, 401, "UNAUTHORIZED");
  }
}

export class NotFoundError extends ServiceError {
  constructor(message = "Resource not found") {
    super(message, 404, "NOT_FOUND");
  }
}

export class ConflictError extends ServiceError {
  constructor(message = "Version conflict: reload and try again") {
    super(message, 409, "VERSION_CONFLICT");
  }
}

export class ClosedError extends ServiceError {
  constructor(message = "Plan is closed for new responses") {
    super(message, 403, "PLAN_CLOSED");
  }
}

export class RateLimitError extends ServiceError {
  constructor(message = "Too many requests; please wait and try again") {
    super(message, 429, "RATE_LIMITED");
  }
}
