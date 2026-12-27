import type { CafeRepository } from '@/database/repositories/cafeRepository';
import type { SettingsRepository } from '@/database/repositories/settingsRepository';
import type { AppSetting, CafeProfile } from '@/types/models';
import type { SaveCafeProfileInput, UpdateSettingsBatchInput } from '@/types/ipc';
import { saveCafeProfileSchema, updateSettingsBatchSchema } from '@/utils/validation';
import type { AppLogger } from './logger';

export class DomainValidationError extends Error {
  constructor(
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'DomainValidationError';
  }
}

export class CafeService {
  constructor(
    private readonly cafeRepo: CafeRepository,
    private readonly settingsRepo: SettingsRepository,
    private readonly logger: AppLogger
  ) {}

  getProfile(): CafeProfile {
    return this.cafeRepo.getActiveCafe();
  }

  saveProfile(rawInput: unknown): CafeProfile {
    const parsed = saveCafeProfileSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid café profile data.',
        parsed.error.flatten()
      );
    }

    const input: SaveCafeProfileInput = parsed.data;
    const saved = this.cafeRepo.saveProfile(input);
    this.logger.info('CafeService', 'Café profile saved', {
      cafeId: saved.id,
      name: saved.name,
      isInitialized: saved.isInitialized
    });
    return saved;
  }

  getAllSettings(): AppSetting[] {
    return this.settingsRepo.getAll();
  }

  updateSettingsBatch(rawInput: unknown): AppSetting[] {
    const parsed = updateSettingsBatchSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid settings payload.',
        parsed.error.flatten()
      );
    }

    const input: UpdateSettingsBatchInput = parsed.data;
    for (const item of input.items) {
      this.validateSettingRule(item.key, item.value);
    }

    const updated = this.settingsRepo.upsertBatch(input.items);
    this.logger.info('CafeService', 'Settings updated', {
      keys: input.items.map((i) => i.key)
    });
    return updated;
  }

  private validateSettingRule(key: string, value: string): void {
    switch (key) {
      case 'business.date_format':
        if (!['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'].includes(value)) {
          throw new DomainValidationError(`Unsupported date format: ${value}`);
        }
        break;
      case 'business.time_format':
        if (!['12h', '24h'].includes(value)) {
          throw new DomainValidationError(`Unsupported time format: ${value}`);
        }
        break;
      case 'business.allow_negative_stock':
      case 'tax.enabled':
      case 'receipt.show_phone':
      case 'receipt.show_address':
      case 'receipt.show_gstin':
      case 'backup.auto_daily_enabled':
        if (!['true', 'false'].includes(value)) {
          throw new DomainValidationError(`Setting ${key} must be "true" or "false".`);
        }
        break;
      case 'receipt.paper_width_mm':
        if (!['58', '80'].includes(value)) {
          throw new DomainValidationError('Receipt paper width must be 58 or 80 mm.');
        }
        break;
      case 'tax.default_rate_bps': {
        const num = Number(value);
        if (!Number.isInteger(num) || num < 0 || num > 5000) {
          throw new DomainValidationError(
            'Default tax rate must be an integer between 0 and 5000 basis points (0% to 50%).'
          );
        }
        break;
      }
      case 'backup.retention_days': {
        const days = Number(value);
        if (!Number.isInteger(days) || days < 1 || days > 365) {
          throw new DomainValidationError('Backup retention must be between 1 and 365 days.');
        }
        break;
      }
      default:
        break;
    }
  }
}
