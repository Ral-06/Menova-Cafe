import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import type { MenovaDb } from '@/database/client';
import { auditLogs, permissions, roles, users, type UserRow } from '@/database/schema';
import type { AuthSessionState, PermissionKey, RoleName, UserAccount } from '@/types/models';
import type {
  ChangePasswordInput,
  LoginInput,
  SaveUserInput,
  SetupOwnerAccountInput
} from '@/types/ipc';
import {
  changePasswordSchema,
  loginSchema,
  saveUserSchema,
  setupOwnerAccountSchema
} from '@/utils/validation';
import { DomainValidationError } from './cafeService';
import type { AppLogger } from './logger';

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const KEY_LEN = 64;

export function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(plain, salt, KEY_LEN, SCRYPT_PARAMS).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derivedBuf = scryptSync(plain, salt, KEY_LEN, SCRYPT_PARAMS);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derivedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(derivedBuf, expectedBuf);
}

export class AuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthorizationError';
  }
}

export class AuthService {
  private currentUserId: string | null = null;

  constructor(
    private readonly db: MenovaDb,
    private readonly logger: AppLogger
  ) {}

  private mapUser(row: UserRow, roleName: RoleName): UserAccount {
    return {
      id: row.id,
      username: row.username,
      fullName: row.fullName,
      role: roleName,
      isActive: row.isActive === 1,
      lastLoginAt: row.lastLoginAt ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    };
  }

  private getRoleMaps() {
    const roleRows = this.db.select().from(roles).all();
    const idToName = new Map<string, RoleName>();
    const nameToId = new Map<RoleName, string>();
    for (const r of roleRows) {
      idToName.set(r.id, r.name as RoleName);
      nameToId.set(r.name as RoleName, r.id);
    }
    return { idToName, nameToId };
  }

  private getPermissionsForRoleId(roleId: string): PermissionKey[] {
    return this.db
      .select()
      .from(permissions)
      .where(eq(permissions.roleId, roleId))
      .all()
      .filter((p) => p.allowed === 1)
      .map((p) => p.permissionKey as PermissionKey);
  }

  hasAnyUsers(): boolean {
    const first = this.db.select({ id: users.id }).from(users).limit(1).get();
    return Boolean(first);
  }

  getActorName(): string {
    const session = this.getSessionState();
    return session.currentUser ? `${session.currentUser.fullName} (${session.currentUser.role})` : 'Local Setup';
  }

  getSessionState(): AuthSessionState {
    const allUsers = this.db.select().from(users).all();
    if (allUsers.length === 0) {
      return {
        hasUsers: false,
        authenticated: true,
        currentUser: null,
        permissions: []
      };
    }

    if (!this.currentUserId) {
      return {
        hasUsers: true,
        authenticated: false,
        currentUser: null,
        permissions: []
      };
    }

    const row = allUsers.find((u) => u.id === this.currentUserId && u.isActive === 1);
    if (!row) {
      this.currentUserId = null;
      return {
        hasUsers: true,
        authenticated: false,
        currentUser: null,
        permissions: []
      };
    }

    const { idToName } = this.getRoleMaps();
    const roleName = idToName.get(row.roleId) ?? 'cashier';
    return {
      hasUsers: true,
      authenticated: true,
      currentUser: this.mapUser(row, roleName),
      permissions: this.getPermissionsForRoleId(row.roleId)
    };
  }

  /**
   * Enforces authentication and permission checks once at least one user account exists.
   */
  requirePermission(permission: PermissionKey): void {
    const session = this.getSessionState();
    if (!session.hasUsers) {
      return; // Pre-owner-setup mode
    }
    if (!session.authenticated || !session.currentUser) {
      throw new AuthorizationError('Authentication required. Please sign in.');
    }
    if (!session.permissions.includes(permission)) {
      throw new AuthorizationError(
        `Permission denied: "${permission}" requires an authorized role.`
      );
    }
  }

  requireAuthenticated(): void {
    const session = this.getSessionState();
    if (!session.hasUsers) return;
    if (!session.authenticated || !session.currentUser) {
      throw new AuthorizationError('Authentication required. Please sign in.');
    }
  }

  setupOwner(rawInput: unknown): AuthSessionState {
    const parsed = setupOwnerAccountSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid owner setup details.',
        parsed.error.flatten()
      );
    }

    if (this.hasAnyUsers()) {
      throw new DomainValidationError('Owner account is already initialized.');
    }

    const input: SetupOwnerAccountInput = parsed.data;
    const now = new Date().toISOString();
    const { nameToId } = this.getRoleMaps();
    const ownerRoleId = nameToId.get('owner');
    if (!ownerRoleId) {
      throw new DomainValidationError('Owner role missing from database.');
    }

    const userId = randomUUID();
    const passwordHash = hashPassword(input.password);

    this.db.transaction((tx) => {
      tx.insert(users)
        .values({
          id: userId,
          username: input.username.toLowerCase(),
          fullName: input.fullName,
          roleId: ownerRoleId,
          passwordHash,
          isActive: 1,
          lastLoginAt: now,
          createdAt: now,
          updatedAt: now
        })
        .run();

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: userId,
          actorName: input.fullName,
          action: 'OWNER_ACCOUNT_INITIALIZED',
          entityType: 'user',
          entityId: userId,
          detailsJson: JSON.stringify({ username: input.username.toLowerCase() }),
          createdAt: now
        })
        .run();
    });

    this.currentUserId = userId;
    this.logger.info('AuthService', 'Owner account initialized', {
      username: input.username.toLowerCase()
    });
    return this.getSessionState();
  }

  login(rawInput: unknown): AuthSessionState {
    const parsed = loginSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid login credentials.',
        parsed.error.flatten()
      );
    }

    const input: LoginInput = parsed.data;
    const row = this.db
      .select()
      .from(users)
      .where(eq(users.username, input.username.trim().toLowerCase()))
      .get();

    if (!row || !verifyPassword(input.password, row.passwordHash)) {
      this.logger.warn('AuthService', 'Failed login attempt', {
        username: input.username.trim().toLowerCase()
      });
      throw new DomainValidationError('Invalid username or password.');
    }
    if (row.isActive !== 1) {
      throw new DomainValidationError('This user account has been deactivated by the owner.');
    }

    const now = new Date().toISOString();
    this.db.transaction((tx) => {
      tx.update(users)
        .set({ lastLoginAt: now, updatedAt: now })
        .where(eq(users.id, row.id))
        .run();

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: row.id,
          actorName: row.fullName,
          action: 'USER_LOGGED_IN',
          entityType: 'user',
          entityId: row.id,
          detailsJson: JSON.stringify({ username: row.username }),
          createdAt: now
        })
        .run();
    });

    this.currentUserId = row.id;
    this.logger.info('AuthService', 'User logged in', { username: row.username });
    return this.getSessionState();
  }

  logout(): AuthSessionState {
    const session = this.getSessionState();
    if (session.currentUser) {
      const now = new Date().toISOString();
      this.db
        .insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: session.currentUser.id,
          actorName: session.currentUser.fullName,
          action: 'USER_LOGGED_OUT',
          entityType: 'user',
          entityId: session.currentUser.id,
          detailsJson: JSON.stringify({ username: session.currentUser.username }),
          createdAt: now
        })
        .run();
    }
    this.currentUserId = null;
    return this.getSessionState();
  }

  changePassword(rawInput: unknown): { changed: true } {
    const session = this.getSessionState();
    if (!session.currentUser) {
      throw new AuthorizationError('Must be signed in to change password.');
    }

    const parsed = changePasswordSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid password input.',
        parsed.error.flatten()
      );
    }

    const input: ChangePasswordInput = parsed.data;
    const row = this.db
      .select()
      .from(users)
      .where(eq(users.id, session.currentUser.id))
      .get();
    if (!row || !verifyPassword(input.currentPassword, row.passwordHash)) {
      throw new DomainValidationError('Current password is incorrect.');
    }

    const now = new Date().toISOString();
    const newHash = hashPassword(input.newPassword);
    this.db.transaction((tx) => {
      tx.update(users)
        .set({ passwordHash: newHash, updatedAt: now })
        .where(eq(users.id, row.id))
        .run();

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: row.id,
          actorName: row.fullName,
          action: 'PASSWORD_CHANGED',
          entityType: 'user',
          entityId: row.id,
          detailsJson: '{}',
          createdAt: now
        })
        .run();
    });

    return { changed: true };
  }

  listUsers(): UserAccount[] {
    const { idToName } = this.getRoleMaps();
    return this.db
      .select()
      .from(users)
      .orderBy(asc(users.username))
      .all()
      .map((u) => this.mapUser(u, idToName.get(u.roleId) ?? 'cashier'));
  }

  saveUser(rawInput: unknown): UserAccount {
    this.requirePermission('users.manage');

    const parsed = saveUserSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DomainValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid user account payload.',
        parsed.error.flatten()
      );
    }

    const input: SaveUserInput = parsed.data;
    const { idToName, nameToId } = this.getRoleMaps();
    const targetRoleId = nameToId.get(input.role);
    if (!targetRoleId) {
      throw new DomainValidationError(`Unknown role: ${input.role}`);
    }

    const normalizedUsername = input.username.toLowerCase();
    const now = new Date().toISOString();

    return this.db.transaction((tx) => {
      const dup = tx
        .select()
        .from(users)
        .where(eq(users.username, normalizedUsername))
        .get();
      if (dup && dup.id !== input.id) {
        throw new DomainValidationError(`Username "${normalizedUsername}" is already taken.`);
      }

      if (input.id) {
        const existing = tx.select().from(users).where(eq(users.id, input.id)).get();
        if (!existing) throw new DomainValidationError('User not found.');

        // Prevent deactivating or demoting the last active owner
        const existingRole = idToName.get(existing.roleId);
        if (existingRole === 'owner' && (input.role !== 'owner' || input.isActive === false)) {
          const otherActiveOwners = tx
            .select()
            .from(users)
            .all()
            .filter(
              (u) =>
                u.id !== existing.id &&
                u.isActive === 1 &&
                idToName.get(u.roleId) === 'owner'
            );
          if (otherActiveOwners.length === 0) {
            throw new DomainValidationError(
              'At least one active Owner account must remain enabled.'
            );
          }
        }

        const nextHash = input.password ? hashPassword(input.password) : existing.passwordHash;
        tx.update(users)
          .set({
            username: normalizedUsername,
            fullName: input.fullName,
            roleId: targetRoleId,
            passwordHash: nextHash,
            isActive: input.isActive === false ? 0 : 1,
            updatedAt: now
          })
          .where(eq(users.id, input.id))
          .run();

        const updated = tx.select().from(users).where(eq(users.id, input.id)).get()!;
        tx.insert(auditLogs)
          .values({
            id: randomUUID(),
            actorId: null,
            actorName: this.getActorName(),
            action: 'USER_UPDATED',
            entityType: 'user',
            entityId: updated.id,
            detailsJson: JSON.stringify({ username: updated.username, role: input.role }),
            createdAt: now
          })
          .run();
        return this.mapUser(updated, input.role);
      }

      if (!input.password) {
        throw new DomainValidationError('Password is required when creating a new user.');
      }

      const id = randomUUID();
      tx.insert(users)
        .values({
          id,
          username: normalizedUsername,
          fullName: input.fullName,
          roleId: targetRoleId,
          passwordHash: hashPassword(input.password),
          isActive: input.isActive === false ? 0 : 1,
          lastLoginAt: null,
          createdAt: now,
          updatedAt: now
        })
        .run();

      const created = tx.select().from(users).where(eq(users.id, id)).get()!;
      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName: this.getActorName(),
          action: 'USER_CREATED',
          entityType: 'user',
          entityId: created.id,
          detailsJson: JSON.stringify({ username: created.username, role: input.role }),
          createdAt: now
        })
        .run();
      return this.mapUser(created, input.role);
    });
  }

  getRolePermissions(): Record<RoleName, PermissionKey[]> {
    const { idToName } = this.getRoleMaps();
    const out: Record<RoleName, PermissionKey[]> = { owner: [], cashier: [] };
    for (const [id, name] of idToName.entries()) {
      out[name] = this.getPermissionsForRoleId(id);
    }
    return out;
  }
}
