const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

export function createLogger({ level = 'info', service = 'placement-intelligence' } = {}) {
  const minLevel = LEVELS[level] ?? LEVELS.info;

  function log(lvl, message, meta = {}) {
    if ((LEVELS[lvl] ?? LEVELS.info) < minLevel) return;
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      level: lvl,
      service,
      msg: message,
      ...meta,
    });
    if (lvl === 'error' || lvl === 'warn') {
      process.stderr.write(`${line}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
  }

  return {
    debug: (m, meta) => log('debug', m, meta),
    info: (m, meta) => log('info', m, meta),
    warn: (m, meta) => log('warn', m, meta),
    error: (m, meta) => log('error', m, meta),
  };
}
