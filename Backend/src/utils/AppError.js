// Use for expected errors: bad input, duplicates, not found.
// The error handler turns it into a JSON response with this status.
class AppError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

module.exports = AppError;
