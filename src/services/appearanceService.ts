import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { AppearanceState, ResolvedTheme, ThemePreference } from '@/types/models';
import { themePreferenceSchema } from '@/utils/validation';
import type { AppLogger } from './logger';

export interface NativeThemeAdapter {
  themeSource: ThemePreference;
  readonly shouldUseDarkColors: boolean;
}

interface StoredAppearancePayload {
  preference: ThemePreference;
  updatedAt: string;
}

/**
 * Manages user appearance preferences (Light / Dark / Follow System) in an isolated JSON file
 * outside the café SQLite database so business records and backups are never affected.
 */
export class AppearanceService {
  private preference: ThemePreference = 'system';

  constructor(
    private readonly filePath: string,
    private readonly nativeTheme: NativeThemeAdapter,
    private readonly logger?: AppLogger
  ) {
    this.preference = this.loadPreferenceFromDisk();
    this.applyNativeThemeSource(this.preference);
  }

  private loadPreferenceFromDisk(): ThemePreference {
    try {
      if (!existsSync(this.filePath)) {
        return 'system';
      }
      const raw = readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoredAppearancePayload>;
      const valid = themePreferenceSchema.safeParse(parsed?.preference);
      return valid.success ? valid.data : 'system';
    } catch {
      return 'system';
    }
  }

  private persistPreferenceToDisk(preference: ThemePreference): void {
    const dir = dirname(this.filePath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    const payload: StoredAppearancePayload = {
      preference,
      updatedAt: new Date().toISOString()
    };
    writeFileSync(this.filePath, `${JSON.stringify(payload, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600
    });
    try {
      chmodSync(dir, 0o700);
      chmodSync(this.filePath, 0o600);
    } catch {
      // Ignore POSIX chmod failures on Windows
    }
  }

  private applyNativeThemeSource(preference: ThemePreference): void {
    if (this.nativeTheme.themeSource !== preference) {
      this.nativeTheme.themeSource = preference;
    }
  }

  getState(): AppearanceState {
    const systemPrefersDark = Boolean(this.nativeTheme.shouldUseDarkColors);
    const resolvedTheme: ResolvedTheme =
      this.preference === 'dark'
        ? 'dark'
        : this.preference === 'light'
          ? 'light'
          : systemPrefersDark
            ? 'dark'
            : 'light';

    return {
      preference: this.preference,
      resolvedTheme,
      systemPrefersDark
    };
  }

  setPreference(rawInput: unknown): AppearanceState {
    const parsed = themePreferenceSchema.parse(rawInput);
    this.preference = parsed;
    this.applyNativeThemeSource(parsed);
    this.persistPreferenceToDisk(parsed);
    const nextState = this.getState();
    this.logger?.info('AppearanceService', 'Updated theme preference', {
      preference: nextState.preference,
      resolvedTheme: nextState.resolvedTheme
    });
    return nextState;
  }
}
