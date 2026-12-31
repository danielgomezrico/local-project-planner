import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const DEFAULT_TIMEOUT_MS = 20_000;

export interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface StreamProcessOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  stdinText?: string;
  signal?: AbortSignal;
  onLine: (line: string) => void;
  onStderrLine?: (line: string) => void;
}

export interface ProcessRunnerPort {
  exec(
    command: string,
    args: string[],
    options?: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number }
  ): Promise<ExecResult>;
  streamLines(
    command: string,
    args: string[],
    options: StreamProcessOptions
  ): Promise<{ exitCode: number }>;
  binaryExists(command: string): Promise<boolean>;
}

export class NodeProcessRunner implements ProcessRunnerPort {
  async exec(
    command: string,
    args: string[],
    options: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number } = {}
  ): Promise<ExecResult> {
    try {
      const { stdout, stderr } = await execFileAsync(command, args, {
        cwd: options.cwd,
        env: options.env ?? process.env,
        timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        maxBuffer: 20 * 1024 * 1024
      });
      return { stdout, stderr, exitCode: 0 };
    } catch (err: unknown) {
      const e = err as {
        stdout?: string;
        stderr?: string;
        code?: number | string | null;
        killed?: boolean;
        message?: string;
      };
      const limitSeconds = (options.timeoutMs ?? DEFAULT_TIMEOUT_MS) / 1000;
      const reason = e.killed
        ? `${command} gave no answer in ${limitSeconds} s and was stopped`
        : e.stderr?.trim() || e.message || 'Process failed';
      return {
        stdout: typeof e.stdout === 'string' ? e.stdout : '',
        stderr: reason,
        exitCode: typeof e.code === 'number' ? e.code : 1
      };
    }
  }

  streamLines(
    command: string,
    args: string[],
    options: StreamProcessOptions
  ): Promise<{ exitCode: number }> {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, {
        cwd: options.cwd,
        env: options.env ?? process.env,
        stdio: ['pipe', 'pipe', 'pipe']
      });

      let stdoutBuf = '';
      let stderrBuf = '';

      const onAbort = () => {
        child.kill('SIGTERM');
      };
      options.signal?.addEventListener('abort', onAbort, { once: true });

      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        stdoutBuf += chunk;
        let idx = stdoutBuf.indexOf('\n');
        while (idx !== -1) {
          const line = stdoutBuf.slice(0, idx).replace(/\r$/, '');
          stdoutBuf = stdoutBuf.slice(idx + 1);
          if (line.length > 0) options.onLine(line);
          idx = stdoutBuf.indexOf('\n');
        }
      });

      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk: string) => {
        stderrBuf += chunk;
        let idx = stderrBuf.indexOf('\n');
        while (idx !== -1) {
          const line = stderrBuf.slice(0, idx).replace(/\r$/, '');
          stderrBuf = stderrBuf.slice(idx + 1);
          if (line.length > 0) options.onStderrLine?.(line);
          idx = stderrBuf.indexOf('\n');
        }
      });

      if (options.stdinText !== undefined) {
        child.stdin.write(options.stdinText);
      }
      child.stdin.end();

      child.on('error', (err) => {
        options.signal?.removeEventListener('abort', onAbort);
        reject(err);
      });

      child.on('close', (code) => {
        options.signal?.removeEventListener('abort', onAbort);
        if (stdoutBuf.trim().length > 0) options.onLine(stdoutBuf.trim());
        if (stderrBuf.trim().length > 0) options.onStderrLine?.(stderrBuf.trim());
        resolve({ exitCode: code ?? 0 });
      });
    });
  }

  async binaryExists(command: string): Promise<boolean> {
    const res = await this.exec('which', [command], { timeoutMs: 3000 });
    return res.exitCode === 0 && res.stdout.trim().length > 0;
  }
}
