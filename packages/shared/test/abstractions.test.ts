import { afterEach, describe, expect, it } from 'vitest';
import {
  clearMonitoringSinks,
  configureLoggerSink,
  createServiceToken,
  d,
  e,
  registerMonitoringSink,
  reportError,
  ServiceContainer,
  w
} from '../src/index.js';

function subject() {
  const logs: Array<{ level: string; message: string }> = [];
  configureLoggerSink((level, message) => {
    logs.push({ level, message });
  });
  return { logs, container: new ServiceContainer() };
}

afterEach(() => {
  clearMonitoringSinks();
});

describe('shared logger, monitoring, and DI abstractions', () => {
  it('routes bare d/w/e logger calls to the configured sink', () => {
    const { logs } = subject();
    d('scan started');
    w('stale lease');
    e('bd failed');
    expect(logs.map((l) => l.level)).toEqual(['debug', 'warn', 'error']);
  });

  it('isolates failing monitoring sinks so sibling sinks still receive errors', () => {
    subject();
    const received: string[] = [];
    registerMonitoringSink({
      name: 'broken',
      captureError() {
        throw new Error('sink crashed');
      }
    });
    registerMonitoringSink({
      name: 'healthy',
      captureError(ev) {
        received.push(ev.source);
      }
    });

    expect(() => reportError('monitor', new Error('boom'))).not.toThrow();
    expect(received).toEqual(['monitor']);
  });

  it('resolves singletons and supports one-line test overrides in child containers', () => {
    const { container } = subject();
    const token = createServiceToken<string>('greeting');
    container.register(token, () => 'real');
    expect(container.resolve(token)).toBe('real');

    const child = container.createChild().override(token, 'fake');
    expect(child.resolve(token)).toBe('fake');
    expect(container.resolve(token)).toBe('real');
  });
});
