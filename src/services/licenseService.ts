import { createPublicKey, randomUUID, verify } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { MenovaDb } from '@/database/client';
import { getCurrentMachineFingerprint } from '@/database/machineFingerprint';
import { auditLogs, licenses, type LicenseRow } from '@/database/schema';
import type { LicenseStatusInfo, LicenseUiPhase } from '@/types/models';
import { DomainValidationError } from './cafeService';
import type { AppLogger } from './logger';

/**
 * Bundled H1 Technology Ed25519 PUBLIC verification key ONLY.
 * Private signing keys must never be bundled in the desktop application.
 */
const DEFAULT_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEALG8GeDYlb4ZrVrO9xTAv/Mgab/Cj3/XfThA3YB7Uv9w=
-----END PUBLIC KEY-----`;

const signedLicenseEnvelopeSchema = z.object({
  payload: z.object({
    licenseId: z.string().min(4).max(80),
    productId: z.literal('menova-local'),
    cafeIdentifier: z.string().min(2).max(160),
    machineFingerprint: z.string().trim().min(8).max(64),
    issuedAt: z.string().datetime(),
    expiresAt: z.string().datetime().nullable(),
    isPerpetual: z.boolean()
  }),
  signature: z.string().min(32).max(512)
});

export type SignedLicensePayload = z.infer<typeof signedLicenseEnvelopeSchema>['payload'];

export function canonicalLicensePayloadString(payload: SignedLicensePayload): string {
  return JSON.stringify({
    licenseId: payload.licenseId,
    productId: payload.productId,
    cafeIdentifier: payload.cafeIdentifier,
    machineFingerprint: payload.machineFingerprint.trim().toUpperCase(),
    issuedAt: payload.issuedAt,
    expiresAt: payload.expiresAt,
    isPerpetual: payload.isPerpetual
  });
}

const CLOCK_ROLLBACK_TOLERANCE_MS = 5 * 60 * 1000; // 5 minutes

export class LicenseService {
  private readonly publicKeyPem: string;

  constructor(
    private readonly db: MenovaDb,
    private readonly logger: AppLogger,
    publicKeyPemOverride?: string
  ) {
    // Reject test/override env vars in packaged Electron builds regardless of VITEST=true.
    const isPackagedElectron =
      Boolean(process.versions['electron']) && process.defaultApp !== true;
    const isTestOrUnpackagedHarness =
      !isPackagedElectron &&
      (process.env['VITEST'] === 'true' || process.defaultApp === true);
    this.publicKeyPem =
      publicKeyPemOverride ??
      (isTestOrUnpackagedHarness &&
      process.env['MENOVA_USER_DATA_DIR'] &&
      process.env['MENOVA_TEST_PUBLIC_KEY_PEM']
        ? process.env['MENOVA_TEST_PUBLIC_KEY_PEM']
        : DEFAULT_PUBLIC_KEY_PEM);
  }

  private getRow(): LicenseRow {
    const row = this.db.select().from(licenses).limit(1).get();
    if (!row) {
      throw new DomainValidationError('License record missing from database.');
    }
    return row;
  }

  private verifyStoredEnvelope(rawEnvelopeJson: string): SignedLicensePayload | null {
    try {
      const parsed = signedLicenseEnvelopeSchema.safeParse(JSON.parse(rawEnvelopeJson));
      if (!parsed.success) return null;
      const { payload, signature } = parsed.data;
      const pubKey = createPublicKey(this.publicKeyPem);
      const ok = verify(
        null,
        Buffer.from(canonicalLicensePayloadString(payload), 'utf8'),
        pubKey,
        Buffer.from(signature, 'base64')
      );
      return ok ? payload : null;
    } catch {
      return null;
    }
  }

  evaluateStatus(nowDate = new Date()): LicenseStatusInfo {
    const row = this.getRow();
    const currentFingerprint = getCurrentMachineFingerprint();
    const nowMs = nowDate.getTime();
    const lastSeenMs = new Date(row.lastSeenAt).getTime();

    const clockRollbackDetected = nowMs < lastSeenMs - CLOCK_ROLLBACK_TOLERANCE_MS;

    // Monotonically advance lastSeenAt when clock moves forward
    if (!clockRollbackDetected && nowMs > lastSeenMs) {
      this.db
        .update(licenses)
        .set({ lastSeenAt: nowDate.toISOString(), updatedAt: nowDate.toISOString() })
        .where(eq(licenses.id, row.id))
        .run();
    }

    // Active signed license check (re-verifies Ed25519 signature + live machine binding every launch/check)
    if (row.status === 'active' && row.signatureVerified === 1) {
      const verifiedPayload = row.licenseKey ? this.verifyStoredEnvelope(row.licenseKey) : null;
      const machineMatches =
        verifiedPayload !== null &&
        verifiedPayload.machineFingerprint.trim().toUpperCase() === currentFingerprint;

      if (!verifiedPayload || !machineMatches) {
        const message = !verifiedPayload
          ? 'Stored license signature could not be verified. Please activate a genuine signed license key.'
          : `License is bound to terminal ${verifiedPayload.machineFingerprint.trim().toUpperCase()}, not this computer (${currentFingerprint}). Request a hardware replacement key from H1 Technology.`;
        return {
          productId: row.productId,
          cafeIdentifier: row.cafeIdentifier,
          status: 'expired',
          uiPhase: 'expired',
          trialStartedAt: row.trialStartedAt,
          trialEndsAt: row.trialEndsAt,
          daysRemaining: 0,
          issuedAt: row.issuedAt ?? null,
          expiresAt: row.expiresAt ?? null,
          isPerpetual: row.isPerpetual === 1,
          signatureVerified: Boolean(verifiedPayload),
          clockRollbackDetected,
          businessOperationsLocked: true,
          machineFingerprint: currentFingerprint,
          statusMessage: message
        };
      }

      const expiresMs = verifiedPayload.expiresAt
        ? new Date(verifiedPayload.expiresAt).getTime()
        : null;
      const isExpired =
        clockRollbackDetected ||
        (!verifiedPayload.isPerpetual && expiresMs !== null && nowMs > expiresMs);

      if (!isExpired) {
        const daysRemaining =
          verifiedPayload.isPerpetual || expiresMs === null
            ? 9999
            : Math.max(0, Math.ceil((expiresMs - nowMs) / (24 * 60 * 60 * 1000)));
        return {
          productId: row.productId,
          cafeIdentifier: verifiedPayload.cafeIdentifier,
          status: 'active',
          uiPhase: 'active',
          trialStartedAt: row.trialStartedAt,
          trialEndsAt: row.trialEndsAt,
          daysRemaining,
          issuedAt: verifiedPayload.issuedAt,
          expiresAt: verifiedPayload.expiresAt,
          isPerpetual: verifiedPayload.isPerpetual,
          signatureVerified: true,
          clockRollbackDetected: false,
          businessOperationsLocked: false,
          machineFingerprint: currentFingerprint,
          statusMessage: verifiedPayload.isPerpetual
            ? `Licensed (Perpetual) for ${verifiedPayload.cafeIdentifier}`
            : `Licensed for ${verifiedPayload.cafeIdentifier} (${daysRemaining} days remaining)`
        };
      }

      return {
        productId: row.productId,
        cafeIdentifier: verifiedPayload.cafeIdentifier,
        status: 'expired',
        uiPhase: 'expired',
        trialStartedAt: row.trialStartedAt,
        trialEndsAt: row.trialEndsAt,
        daysRemaining: 0,
        issuedAt: verifiedPayload.issuedAt,
        expiresAt: verifiedPayload.expiresAt,
        isPerpetual: verifiedPayload.isPerpetual,
        signatureVerified: true,
        clockRollbackDetected,
        businessOperationsLocked: true,
        machineFingerprint: currentFingerprint,
        statusMessage: clockRollbackDetected
          ? 'System clock rollback detected. Restore accurate date/time or reactivate license.'
          : 'Commercial license has expired. Activate a renewed license key to continue.'
      };
    }

    // 7-Day Trial Evaluation
    const trialStartMs = new Date(row.trialStartedAt).getTime();
    const trialEndMs = new Date(row.trialEndsAt).getTime();
    const elapsedDays = Math.max(0, (nowMs - trialStartMs) / (24 * 60 * 60 * 1000));
    const daysRemaining = Math.max(0, Math.ceil((trialEndMs - nowMs) / (24 * 60 * 60 * 1000)));

    let uiPhase: LicenseUiPhase = 'trial_normal';
    let status: 'trial' | 'expired' = 'trial';
    let businessOperationsLocked = false;
    let statusMessage = `7-Day Trial active (${daysRemaining} days remaining).`;

    if (clockRollbackDetected) {
      uiPhase = 'expired';
      status = 'expired';
      businessOperationsLocked = true;
      statusMessage =
        'System clock rollback detected during trial. Restore accurate date/time or activate a license.';
    } else if (nowMs > trialEndMs) {
      uiPhase = 'expired';
      status = 'expired';
      businessOperationsLocked = true;
      statusMessage =
        '7-Day Trial has expired. Business operations are locked until a valid license key is activated.';
    } else if (elapsedDays >= 5) {
      uiPhase = 'trial_warning';
      statusMessage = `Trial expires soon (${daysRemaining} day(s) remaining). Activate a license to avoid interruption.`;
    } else if (elapsedDays >= 4) {
      uiPhase = 'trial_reminder';
      statusMessage = `Trial Day 5 reminder (${daysRemaining} day(s) remaining). Consider activating your license.`;
    }

    return {
      productId: row.productId,
      cafeIdentifier: row.cafeIdentifier,
      status,
      uiPhase,
      trialStartedAt: row.trialStartedAt,
      trialEndsAt: row.trialEndsAt,
      daysRemaining,
      issuedAt: null,
      expiresAt: null,
      isPerpetual: false,
      signatureVerified: false,
      clockRollbackDetected,
      businessOperationsLocked,
      machineFingerprint: currentFingerprint,
      statusMessage
    };
  }

  activateLicense(rawLicenseInput: string, nowDate = new Date()): LicenseStatusInfo {
    let decodedJson: unknown;
    try {
      const trimmed = rawLicenseInput.trim();
      const rawText = trimmed.startsWith('{')
        ? trimmed
        : Buffer.from(trimmed, 'base64').toString('utf8');
      decodedJson = JSON.parse(rawText);
    } catch {
      throw new DomainValidationError(
        'Invalid license format. Paste the signed JSON or Base64 license token.'
      );
    }

    const parsed = signedLicenseEnvelopeSchema.safeParse(decodedJson);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Malformed license payload.'
      );
    }

    const { payload, signature } = parsed.data;
    const normalizedPayload: SignedLicensePayload = {
      ...payload,
      machineFingerprint: payload.machineFingerprint.trim().toUpperCase()
    };
    const messageBuf = Buffer.from(canonicalLicensePayloadString(normalizedPayload), 'utf8');
    const sigBuf = Buffer.from(signature, 'base64');

    let isValidSig = false;
    try {
      const pubKey = createPublicKey(this.publicKeyPem);
      isValidSig = verify(null, messageBuf, pubKey, sigBuf);
    } catch {
      isValidSig = false;
    }

    if (!isValidSig) {
      this.logger.warn('LicenseService', 'Rejected license with invalid Ed25519 signature', {
        licenseId: normalizedPayload.licenseId
      });
      throw new DomainValidationError('License signature verification failed.');
    }

    const currentFingerprint = getCurrentMachineFingerprint();
    if (normalizedPayload.machineFingerprint !== currentFingerprint) {
      this.logger.warn('LicenseService', 'Rejected cross-machine license activation', {
        licenseId: normalizedPayload.licenseId,
        expectedFingerprint: normalizedPayload.machineFingerprint,
        currentFingerprint
      });
      throw new DomainValidationError(
        `This license key is bound to terminal ${normalizedPayload.machineFingerprint}, not this computer (${currentFingerprint}).`
      );
    }

    if (!normalizedPayload.isPerpetual && normalizedPayload.expiresAt) {
      if (new Date(normalizedPayload.expiresAt).getTime() <= nowDate.getTime()) {
        throw new DomainValidationError('This license key is already expired.');
      }
    }

    const row = this.getRow();
    const nowIso = nowDate.toISOString();

    this.db.transaction((tx) => {
      tx.update(licenses)
        .set({
          cafeIdentifier: normalizedPayload.cafeIdentifier,
          licenseKey: JSON.stringify({ payload: normalizedPayload, signature }),
          status: 'active',
          lastSeenAt: nowIso,
          issuedAt: normalizedPayload.issuedAt,
          expiresAt: normalizedPayload.isPerpetual ? null : normalizedPayload.expiresAt,
          isPerpetual: normalizedPayload.isPerpetual ? 1 : 0,
          signatureVerified: 1,
          machineFingerprint: currentFingerprint,
          updatedAt: nowIso
        })
        .where(eq(licenses.id, row.id))
        .run();

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName: 'Owner',
          action: 'LICENSE_ACTIVATED',
          entityType: 'license',
          entityId: normalizedPayload.licenseId,
          detailsJson: JSON.stringify({
            cafeIdentifier: normalizedPayload.cafeIdentifier,
            machineFingerprint: currentFingerprint,
            isPerpetual: normalizedPayload.isPerpetual,
            expiresAt: normalizedPayload.expiresAt
          }),
          createdAt: nowIso
        })
        .run();
    });

    this.logger.info('LicenseService', 'License activated', {
      licenseId: normalizedPayload.licenseId,
      cafeIdentifier: normalizedPayload.cafeIdentifier,
      machineFingerprint: currentFingerprint
    });

    return this.evaluateStatus(nowDate);
  }
}
