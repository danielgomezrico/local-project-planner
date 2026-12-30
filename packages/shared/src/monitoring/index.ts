import { e } from '../logger/index.js';

export interface MonitoringErrorEvent {
  source: string;
  error: unknown;
  context?: Record<string, unknown>;
}

export interface MonitoringMetricEvent {
  name: string;
  value: number;
  tags?: Record<string, string>;
}

export interface MonitoringSink {
  readonly name: string;
  captureError(event: MonitoringErrorEvent): void;
  captureMetric?(event: MonitoringMetricEvent): void;
}

const sinks: MonitoringSink[] = [];

export function registerMonitoringSink(sink: MonitoringSink): () => void {
  sinks.push(sink);
  return () => {
    const idx = sinks.indexOf(sink);
    if (idx >= 0) sinks.splice(idx, 1);
  };
}

export function clearMonitoringSinks(): void {
  sinks.length = 0;
}

export function reportError(
  source: string,
  error: unknown,
  context?: Record<string, unknown>
): void {
  const detail = error instanceof Error ? error.message : String(error);
  e(`${source}: ${detail}`, context);
  for (const sink of [...sinks]) {
    try {
      sink.captureError({ source, error, context });
    } catch {}
  }
}

export function reportMetric(name: string, value: number, tags?: Record<string, string>): void {
  for (const sink of [...sinks]) {
    if (!sink.captureMetric) continue;
    try {
      sink.captureMetric({ name, value, tags });
    } catch {}
  }
}
