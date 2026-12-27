import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync
} from 'node:fs';
import { join } from 'node:path';
import type { LogEntry, LogLevel } from '@/types/models';

const MAX_LOG_FILES_TO_KEEP = 14;

export class AppLogger {
  private readonly logDir: string;
  private readonly recentBuffer: LogEntry[] = [];
  private readonly maxBuffer = 200;

  constructor(logDir: string) {
    this.logDir = logDir;
    if (!existsSync(this.logDir)) {
      mkdirSync(this.logDir, { recursive: true });
    }
    this.rotateOldLogs();
  }

  getCurrentLogFilePath(): string {
    const dateStr = new Date().toISOString().slice(0, 10);
    return join(this.logDir, `menova-${dateStr}.log`);
  }

  info(scope: string, message: string, meta?: Record<string, unknown>): void {
    this.write('info', scope, message, meta);
  }

  warn(scope: string, message: string, meta?: Record<string, unknown>): void {
    this.write('warn', scope, message, meta);
  }

  error(scope: string, message: string, meta?: Record<string, unknown>): void {
    this.write('error', scope, message, meta);
  }

  fatal(scope: string, message: string, meta?: Record<string, unknown>): void {
    this.write('fatal', scope, message, meta);
  }

  getRecent(limit = 100): LogEntry[] {
    const filePath = this.getCurrentLogFilePath();
    if (!existsSync(filePath)) {
      return [...this.recentBuffer].slice(-limit).reverse();
    }

    try {
      const content = readFileSync(filePath, 'utf8');
      const lines = content.trim().split('\n').filter(Boolean);
      const parsed: LogEntry[] = [];
      for (const line of lines.slice(-limit)) {
        try {
          parsed.push(JSON.parse(line) as LogEntry);
        } catch {
          // Skip malformed log lines safely
        }
      }
      return parsed.reverse();
    } catch {
      return [...this.recentBuffer].slice(-limit).reverse();
    }
  }

  private write(
    level: LogLevel,
    scope: string,
    message: string,
    meta?: Record<string, unknown>
  ): void {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      scope,
      message,
      ...(meta && Object.keys(meta).length > 0 ? { meta } : {})
    };

    this.recentBuffer.push(entry);
    if (this.recentBuffer.length > this.maxBuffer) {
      this.recentBuffer.shift();
    }

    try {
      appendFileSync(this.getCurrentLogFilePath(), `${JSON.stringify(entry)}\n`, 'utf8');
    } catch (err) {
      console.error('[MenovaLogger] Failed writing log file:', err);
    }
  }

  private rotateOldLogs(): void {
    try {
      const files = readdirSync(this.logDir)
        .filter((f) => /^menova-\d{4}-\d{2}-\d{2}\.log$/.test(f))
        .sort();
      if (files.length <= MAX_LOG_FILES_TO_KEEP) {
        return;
      }
      const toRemove = files.slice(0, files.length - MAX_LOG_FILES_TO_KEEP);
      for (const file of toRemove) {
        unlinkSync(join(this.logDir, file));
      }
    } catch {
      // Rotation failure must not block startup
    }
  }
}
