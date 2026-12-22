const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value) {
  return UUID_RE.test(String(value || ''));
}

export function validateUuidParam(label = 'ID') {
  return (_req, res, next, val) => {
    if (!isValidUuid(val)) {
      return res.status(400).json({ error: `Invalid ${label}` });
    }
    next();
  };
}
