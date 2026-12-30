export type LogLevel = 'debug' | 'warn' | 'error';

export type LogSink = (level: LogLevel, message: string, context?: Record<string, unknown>) => void;

let activeSink: LogSink = (level, message, context) => {
  const payload = context ? ` ${JSON.stringify(context)}` : '';
  const line = `[${level}] ${message}${payload}\n`;
  if (typeof process !== 'undefined' && process.stderr) {
    process.stderr.write(line);
  }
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
