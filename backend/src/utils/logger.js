const levels = ['debug', 'info', 'warn', 'error'];

function ts() {
  return new Date().toISOString();
}

function log(level, message, meta) {
  const line = { ts: ts(), level, msg: message, ...(meta && typeof meta === 'object' ? meta : {}) };
  const out = JSON.stringify(line);
  if (level === 'error') console.error(out);
  else if (level === 'warn') console.warn(out);
  else console.log(out);
}

export const logger = {
  debug: (msg, meta) => { if (process.env.LOG_LEVEL === 'debug') log('debug', msg, meta); },
  info: (msg, meta) => log('info', msg, meta),
  warn: (msg, meta) => log('warn', msg, meta),
  error: (msg, meta) => log('error', msg, meta),
};
