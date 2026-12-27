import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppearanceService, type NativeThemeAdapter } from '@/services/appearanceService';
import type { ThemePreference } from '@/types/models';

class MockNativeTheme implements NativeThemeAdapter {
  themeSource: ThemePreference = 'system';
  osIsDark = false;

  constructor(osIsDark = false) {
    this.osIsDark = osIsDark;
  }

  get shouldUseDarkColors(): boolean {
    if (this.themeSource === 'dark') return true;
    if (this.themeSource === 'light') return false;
    return this.osIsDark;
  }
}

describe('AppearanceService Persistence & System Theme Detection', () => {
  const tempDirs: string[] = [];

  function makeAppearancePath(): { dir: string; filePath: string } {
    const dir = mkdtempSync(join(tmpdir(), 'menova-appearance-unit-'));
    tempDirs.push(dir);
    return { dir, filePath: join(dir, 'appearance.json') };
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('defaults to follow-system on clean startup and reflects OS dark preference dynamically', () => {
    const { filePath } = makeAppearancePath();
    const nativeLight = new MockNativeTheme(false);
    const serviceLight = new AppearanceService(filePath, nativeLight);

    expect(serviceLight.getState()).toEqual({
      preference: 'system',
      resolvedTheme: 'light',
      systemPrefersDark: false
    });
    expect(nativeLight.themeSource).toBe('system');
    expect(existsSync(filePath)).toBe(false);

    const nativeDark = new MockNativeTheme(true);
    const serviceDark = new AppearanceService(filePath, nativeDark);
    expect(serviceDark.getState()).toEqual({
      preference: 'system',
      resolvedTheme: 'dark',
      systemPrefersDark: true
    });
  });

  it('persists light/dark/system choices cleanly outside SQLite and restores across restarts', () => {
    const { dir, filePath } = makeAppearancePath();
    const sqliteDummyPath = join(dir, 'data', 'menova.db');

    const native1 = new MockNativeTheme(false);
    const service1 = new AppearanceService(filePath, native1);

    const darkState = service1.setPreference('dark');
    expect(darkState).toEqual({
      preference: 'dark',
      resolvedTheme: 'dark',
      systemPrefersDark: true
    });
    expect(native1.themeSource).toBe('dark');
    expect(existsSync(filePath)).toBe(true);
    expect(existsSync(sqliteDummyPath)).toBe(false);

    const mode = statSync(filePath).mode & 0o777;
    expect(mode).toBe(0o600);

    const stored = JSON.parse(readFileSync(filePath, 'utf8')) as { preference: string };
    expect(stored.preference).toBe('dark');

    // Simulate cold app restart against light OS
    const native2 = new MockNativeTheme(false);
    const service2 = new AppearanceService(filePath, native2);
    expect(native2.themeSource).toBe('dark');
    expect(service2.getState()).toEqual({
      preference: 'dark',
      resolvedTheme: 'dark',
      systemPrefersDark: true
    });

    // Switch back to system when OS is light -> immediately resolves back to light
    const systemState = service2.setPreference('system');
    expect(systemState).toEqual({
      preference: 'system',
      resolvedTheme: 'light',
      systemPrefersDark: false
    });
    expect(native2.themeSource).toBe('system');
  });

  it('recovers gracefully from corrupt appearance files and rejects invalid theme strings', () => {
    const { filePath } = makeAppearancePath();
    writeFileSync(filePath, '{not-valid-json', 'utf8');

    const nativeTheme = new MockNativeTheme(true);
    const service = new AppearanceService(filePath, nativeTheme);

    expect(service.getState()).toEqual({
      preference: 'system',
      resolvedTheme: 'dark',
      systemPrefersDark: true
    });

    writeFileSync(filePath, JSON.stringify({ preference: 'invalid-mode' }), 'utf8');
    const service2 = new AppearanceService(filePath, new MockNativeTheme(false));
    expect(service2.getState().preference).toBe('system');

    expect(() => service2.setPreference('sepia')).toThrow();
  });
});
