// Structured error and event logger for ServeQ / QRAVE backend
function formatEntry(level, context, message, meta = {}) {
  return JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    context,
    message,
    ...meta,
  });
}

function logInfo(context, message, meta = {}) {
  console.log(formatEntry('info', context, message, meta));
}

function logWarn(context, message, meta = {}) {
  console.warn(formatEntry('warn', context, message, meta));
}

function logError(context, err, meta = {}) {
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;
  console.error(
    formatEntry('error', context, message, {
      ...meta,
      ...(stack ? { stack } : {}),
    })
  );
}

module.exports = {
  logInfo,
  logWarn,
  logError,
};
