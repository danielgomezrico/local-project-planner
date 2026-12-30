export type LogLevel = 'debug' | 'warn' | 'error';

export type LogSink = (level: LogLevel, message: string, context?: Record<string, unknown>) => void;

type ProcessLike = { stderr?: { write(chunk: string): void } };

let activeSink: LogSink = (level, message, context) => {
  const payload = context ? ` ${JSON.stringify(context)}` : '';
  const line = `[${level}] ${message}${payload}\n`;
  const proc = (globalThis as { process?: ProcessLike }).process;
  proc?.stderr?.write(line);
};

export function configureLoggerSink(sink: LogSink): void {
  activeSink = sink;
}

export function d(message: string, context?: Record<string, unknown>): void {
  activeSink('debug', message, context);
}

export function w(message: string, context?: Record<string, unknown>): void {
  activeSink('warn', message, context);
}

export function e(message: string, context?: Record<string, unknown>): void {
  activeSink('error', message, context);
}
