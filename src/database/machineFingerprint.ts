import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import os from 'node:os';

let cachedRawSeed: string | null = null;

function readWindowsMachineGuid(): string | null {
  if (process.platform !== 'win32') {
    return null;
  }
  try {
    const out = execFileSync(
      'reg.exe',
      ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'],
      { encoding: 'utf8', timeout: 1500, windowsHide: true }
    );
    const match = out.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
    const guid = match?.[1]?.trim();
    return guid && guid.length >= 8 ? guid.toLowerCase() : null;
  } catch {
    return null;
  }
}

function resolveHardwareSeed(): string {
  if (cachedRawSeed) {
    return cachedRawSeed;
  }
  const winGuid = readWindowsMachineGuid();
  if (winGuid) {
    // MachineGuid remains invariant across Windows updates, PC renames, and app reinstalls
    cachedRawSeed = `win-guid|${winGuid}|${process.arch}`;
    return cachedRawSeed;
  }
  cachedRawSeed = `${os.hostname().trim().toLowerCase()}|${process.platform}|${process.arch}`;
  return cachedRawSeed;
}

/**
 * Returns a deterministic 16-character uppercase hex terminal fingerprint.
 * Uses Windows Cryptography MachineGuid when available (invariant across Windows
 * updates and app reinstalls), falling back to normalized host/platform/arch.
 * Test harness overrides are strictly gated to unpackaged/Vitest isolated runs.
 */
export function getCurrentMachineFingerprint(): string {
  // Reject test fingerprint env overrides in packaged Electron binaries.
  const isPackagedElectron =
    Boolean(process.versions['electron']) && process.defaultApp !== true;
  const isTestOrUnpackagedHarness =
    !isPackagedElectron &&
    (process.env['VITEST'] === 'true' || process.defaultApp === true);
  if (
    isTestOrUnpackagedHarness &&
    process.env['MENOVA_USER_DATA_DIR'] &&
    process.env['MENOVA_TEST_MACHINE_FINGERPRINT']
  ) {
    return process.env['MENOVA_TEST_MACHINE_FINGERPRINT'].trim().toUpperCase();
  }

  return createHash('sha256')
    .update(`menova-hw-v1|${resolveHardwareSeed()}`)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
}
