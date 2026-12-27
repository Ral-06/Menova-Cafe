import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeDatabase } from '@/database/client';
import { getCurrentMachineFingerprint } from '@/database/machineFingerprint';
import { licenses } from '@/database/schema';
import { LicenseService } from '@/services/licenseService';
import { AppLogger } from '@/services/logger';

const ROOT = resolve(process.cwd());
const MIGRATIONS_DIR = join(ROOT, 'src/database/migrations');

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...walkFiles(full));
    } else if (/\.(ts|tsx|js|mjs|cjs)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

describe('Task 5: Commercial Ed25519 Licensing & Private Key Isolation Audit', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const d of tempDirs.splice(0)) {
      rmSync(d, { recursive: true, force: true });
    }
  });

  it('never bundles any Ed25519 private signing key in application source code', () => {
    const files = [...walkFiles(join(ROOT, 'src')), ...walkFiles(join(ROOT, 'electron'))];
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      expect(content).not.toContain('BEGIN PRIVATE KEY');
      expect(content).not.toContain('BEGIN EC PRIVATE KEY');
      expect(content).not.toContain('BEGIN RSA PRIVATE KEY');
    }
  });

  it('enforces machineFingerprint binding on activation & subsequent launches, supports 30d/365d/perpetual & reissue, and rejects tampered/copied/expired keys', () => {
    const dir = mkdtempSync(join(tmpdir(), 'menova-lic-audit-'));
    tempDirs.push(dir);
    const prevUserData = process.env['MENOVA_USER_DATA_DIR'];
    const prevFp = process.env['MENOVA_TEST_MACHINE_FINGERPRINT'];
    process.env['MENOVA_USER_DATA_DIR'] = dir;
    process.env['MENOVA_TEST_MACHINE_FINGERPRINT'] = 'CAFE-TERM-A11111';

    try {
      // 1. Run scripts/issue-license.mjs generate-keys in isolated subprocess
      const genOut = execFileSync('node', ['scripts/issue-license.mjs', 'generate-keys'], {
        cwd: ROOT,
        encoding: 'utf8'
      });
      const pubMatch = genOut.match(/-----BEGIN PUBLIC KEY-----[\s\S]+?-----END PUBLIC KEY-----/);
      const privMatch = genOut.match(/-----BEGIN PRIVATE KEY-----[\s\S]+?-----END PRIVATE KEY-----/);
      expect(pubMatch?.[0]).toBeTruthy();
      expect(privMatch?.[0]).toBeTruthy();

      const privKeyPath = join(dir, 'offline-admin-private.pem');
      writeFileSync(privKeyPath, privMatch![0] + '\n', 'utf8');

      const issueFor = (args: string[]): string => {
        const out = execFileSync('node', ['scripts/issue-license.mjs', 'issue', ...args], {
          cwd: ROOT,
          encoding: 'utf8'
        });
        return out.split('=== BASE64 LICENSE TOKEN ===')[1]?.trim() ?? '';
      };

      const token30d = issueFor([
        '--private-key',
        privKeyPath,
        '--license-id',
        'LIC-COMM-030',
        '--cafe',
        'Roast House Delhi',
        '--fingerprint',
        'CAFE-TERM-A11111',
        '--days',
        '30'
      ]);
      const token365d = issueFor([
        '--private-key',
        privKeyPath,
        '--license-id',
        'LIC-COMM-365',
        '--cafe',
        'Roast House Delhi',
        '--fingerprint',
        'CAFE-TERM-A11111',
        '--days',
        '365'
      ]);
      const tokenPerpA = issueFor([
        '--private-key',
        privKeyPath,
        '--license-id',
        'LIC-COMM-001',
        '--cafe',
        'Roast House Delhi',
        '--fingerprint',
        'CAFE-TERM-A11111',
        '--perpetual'
      ]);
      const tokenOtherPc = issueFor([
        '--private-key',
        privKeyPath,
        '--license-id',
        'LIC-COMM-OTHER',
        '--cafe',
        'Roast House Delhi',
        '--fingerprint',
        'OTHER-PC-999999',
        '--perpetual'
      ]);
      const expiredToken = issueFor([
        '--private-key',
        privKeyPath,
        '--license-id',
        'LIC-EXP-002',
        '--cafe',
        'Roast House Delhi',
        '--fingerprint',
        'CAFE-TERM-A11111',
        '--days',
        '-1'
      ]);

      const ctx = initializeDatabase(join(dir, 'menova.db'), MIGRATIONS_DIR);
      try {
        const licSvc = new LicenseService(ctx.db, new AppLogger(join(dir, 'logs')), pubMatch![0]);

        // Tampered Base64 JSON fails signature verification
        const decoded = JSON.parse(Buffer.from(tokenPerpA, 'base64').toString('utf8'));
        decoded.payload.cafeIdentifier = 'Hijacked Cafe';
        expect(() => licSvc.activateLicense(JSON.stringify(decoded))).toThrow(
          /signature verification failed/i
        );

        // Key signed for another machine is rejected on activation
        expect(() => licSvc.activateLicense(tokenOtherPc)).toThrow(/bound to terminal/i);

        // Expired license is rejected even with valid signature and machine match
        expect(() => licSvc.activateLicense(expiredToken)).toThrow(/already expired/i);

        // 30-day & 365-day licenses activate cleanly with accurate remaining days
        const act30 = licSvc.activateLicense(token30d);
        expect(act30.status).toBe('active');
        expect(act30.isPerpetual).toBe(false);
        expect(act30.daysRemaining).toBe(30);

        const act365 = licSvc.activateLicense(token365d);
        expect(act365.status).toBe('active');
        expect(act365.daysRemaining).toBe(365);

        // Perpetual license activates cleanly
        const active = licSvc.activateLicense(tokenPerpA);
        expect(active.status).toBe('active');
        expect(active.isPerpetual).toBe(true);
        expect(active.signatureVerified).toBe(true);
        expect(active.businessOperationsLocked).toBe(false);
        expect(active.machineFingerprint).toBe('CAFE-TERM-A11111');

        // Copied database / launch on unauthorized machine locks immediately on evaluateStatus()
        process.env['MENOVA_TEST_MACHINE_FINGERPRINT'] = 'OTHER-PC-999999';
        const movedStatus = licSvc.evaluateStatus();
        expect(movedStatus.businessOperationsLocked).toBe(true);
        expect(movedStatus.status).toBe('expired');
        expect(movedStatus.statusMessage).toMatch(/bound to terminal CAFE-TERM-A11111/i);

        // Hardware replacement reissue for new machine unlocks cleanly!
        const reissued = licSvc.activateLicense(tokenOtherPc);
        expect(reissued.businessOperationsLocked).toBe(false);
        expect(reissued.machineFingerprint).toBe('OTHER-PC-999999');

        // Direct SQLite row tampering is caught on subsequent evaluateStatus()
        ctx.db.update(licenses).set({ licenseKey: '{"payload":{},"signature":"fake"}' }).run();
        const tamperedStatus = licSvc.evaluateStatus();
        expect(tamperedStatus.businessOperationsLocked).toBe(true);
        expect(tamperedStatus.signatureVerified).toBe(false);
      } finally {
        ctx.close();
      }
    } finally {
      if (prevUserData === undefined) delete process.env['MENOVA_USER_DATA_DIR'];
      else process.env['MENOVA_USER_DATA_DIR'] = prevUserData;
      if (prevFp === undefined) delete process.env['MENOVA_TEST_MACHINE_FINGERPRINT'];
      else process.env['MENOVA_TEST_MACHINE_FINGERPRINT'] = prevFp;
    }
  });

  it('ignores test env overrides in packaged Electron mode and restricts DB file permissions', () => {
    const dir = mkdtempSync(join(tmpdir(), 'menova-pkg-guard-'));
    tempDirs.push(dir);
    const dbDir = join(dir, 'data');
    const dbPath = join(dbDir, 'menova.db');
    const ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);

    const prevUserData = process.env['MENOVA_USER_DATA_DIR'];
    const prevFp = process.env['MENOVA_TEST_MACHINE_FINGERPRINT'];
    const prevPub = process.env['MENOVA_TEST_PUBLIC_KEY_PEM'];
    const prevVersionsDesc = Object.getOwnPropertyDescriptor(process, 'versions');
    const prevDefaultAppDesc = Object.getOwnPropertyDescriptor(process, 'defaultApp');

    try {
      if (process.platform !== 'win32') {
        expect(statSync(dbDir).mode & 0o777).toBe(0o700);
        expect(statSync(dbPath).mode & 0o777).toBe(0o600);
      }

      const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
      });
      process.env['MENOVA_USER_DATA_DIR'] = dir;
      process.env['MENOVA_TEST_PUBLIC_KEY_PEM'] = publicKey;
      process.env['MENOVA_TEST_MACHINE_FINGERPRINT'] = 'SPOOFEDFP1234567';

      const packagedVersions = { ...process.versions, electron: '33.0.0' };
      Object.defineProperty(process, 'versions', { value: packagedVersions, configurable: true });
      Object.defineProperty(process, 'defaultApp', { value: undefined, configurable: true });

      const actualFp = getCurrentMachineFingerprint();
      expect(actualFp).not.toBe('SPOOFEDFP1234567');

      const out = execFileSync(
        'node',
        [
          '-e',
          `
          const crypto = require('node:crypto');
          const payload = {
            licenseId: 'LIC-ATTEMPT-1',
            productId: 'menova-local',
            cafeIdentifier: 'Spoofed',
            machineFingerprint: process.env.FP,
            issuedAt: new Date().toISOString(),
            expiresAt: null,
            isPerpetual: true
          };
          const sig = crypto.sign(null, Buffer.from(JSON.stringify(payload)), process.env.PRIV).toString('base64');
          console.log(Buffer.from(JSON.stringify({ payload, signature: sig })).toString('base64'));
          `
        ],
        { env: { ...process.env, FP: actualFp, PRIV: privateKey }, encoding: 'utf8' }
      ).trim();

      const licSvc = new LicenseService(ctx.db, new AppLogger(dir));
      expect(() => licSvc.activateLicense(out)).toThrow(/signature verification failed/i);
    } finally {
      ctx.close();
      if (prevVersionsDesc) Object.defineProperty(process, 'versions', prevVersionsDesc);
      if (prevDefaultAppDesc) Object.defineProperty(process, 'defaultApp', prevDefaultAppDesc);
      else delete (process as unknown as Record<string, unknown>)['defaultApp'];
      if (prevUserData === undefined) delete process.env['MENOVA_USER_DATA_DIR'];
      else process.env['MENOVA_USER_DATA_DIR'] = prevUserData;
      if (prevFp === undefined) delete process.env['MENOVA_TEST_MACHINE_FINGERPRINT'];
      else process.env['MENOVA_TEST_MACHINE_FINGERPRINT'] = prevFp;
      if (prevPub === undefined) delete process.env['MENOVA_TEST_PUBLIC_KEY_PEM'];
      else process.env['MENOVA_TEST_PUBLIC_KEY_PEM'] = prevPub;
    }
  });
});
