const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Postgres throws a 500-style error on a malformed uuid. Check first, return 400.
module.exports = (value) => UUID_RE.test(String(value));
