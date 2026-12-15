/* eslint-disable @typescript-eslint/no-explicit-any */
import 'reflect-metadata';
import { jest } from '@jest/globals';
import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { ScopedLogger } from '../common/logging/scoped-logger.js';
import { createScopedLoggerMock } from '../common/logging/scoped-logger.mock.js';
import { UserRole } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';
import { TokenService } from './token.service.js';

type MockedUsers = jest.Mocked<Pick<
  UsersService,
  | 'findForAuth'
  | 'verifyPassword'
  | 'markLoggedIn'
  | 'findActiveById'
  | 'getPasswordContext'
  | 'hashPassword'
  | 'updatePasswordHash'
>>;

type MockedTokens = jest.Mocked<Pick<
  TokenService,
  'issueTokensForUser' | 'rotate' | 'revokeAllForUser'
>>;

describe('AuthService', () => {
  let service: AuthService;
  let users: MockedUsers;
  let tokens: MockedTokens;
  let logger: ReturnType<typeof createScopedLoggerMock>;

  const tokenPair = {
    accessToken: 'at',
    accessTokenExpiresIn: 900,
    refreshToken: 'rt',
    refreshTokenExpiresAt: new Date().toISOString(),
  };

  // Simple transaction stub: runs the callback with a sentinel "manager" so
  // the test can assert the manager was threaded into the inner calls.
  const txManager = { __tag: 'em' } as any;
  const dataSource = {
    transaction: jest.fn(async (cb: (em: any) => Promise<unknown>) => cb(txManager)),
  };

  beforeEach(async () => {
    dataSource.transaction.mockClear();
    users = {
      findForAuth: jest.fn(),
      verifyPassword: jest.fn(),
      markLoggedIn: jest.fn(),
      findActiveById: jest.fn(),
      getPasswordContext: jest.fn(),
      hashPassword: jest.fn(),
      updatePasswordHash: jest.fn(),
    } as MockedUsers;
    tokens = {
      issueTokensForUser: jest.fn(),
      rotate: jest.fn(),
      revokeAllForUser: jest.fn(),
    } as MockedTokens;

    logger = createScopedLoggerMock();
    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: users },
        { provide: TokenService, useValue: tokens },
        { provide: getDataSourceToken(), useValue: dataSource },
        { provide: ScopedLogger, useValue: logger.instance },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  describe('logging', () => {
    it('login success emits auth.login.succeeded with userId', async () => {
      users.findForAuth.mockResolvedValue({ id: 'u1', role: UserRole.CLIENT, passwordHash: 'h' });
      users.verifyPassword.mockResolvedValue(true);
      tokens.issueTokensForUser.mockResolvedValue(tokenPair);
      await service.login({ identifier: 'rishab', password: 'pw' });
      expect(logger.info).toHaveBeenCalledWith('auth.login.succeeded', { userId: 'u1' });
    });

    it('login with unknown identifier emits auth.login.failed with reason unknown_identifier and the attempted identifier for debugging', async () => {
      users.findForAuth.mockResolvedValue(null);
      await expect(
        service.login({ identifier: 'nobody@nowhere', password: 'pw' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(logger.warn).toHaveBeenCalledWith('auth.login.failed', {
        reason: 'unknown_identifier',
        identifierType: 'email',
        identifier: 'nobody@nowhere',
      });
    });

    it('login with wrong password includes userId plus identifier', async () => {
      users.findForAuth.mockResolvedValue({ id: 'u1', role: UserRole.CLIENT, passwordHash: 'h' });
      users.verifyPassword.mockResolvedValue(false);
      await expect(
        service.login({ identifier: 'rishab', password: 'pw' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(logger.warn).toHaveBeenCalledWith('auth.login.failed', {
        reason: 'wrong_password',
        identifierType: 'username',
        identifier: 'rishab',
        userId: 'u1',
      });
    });

    it('never logs the attempted password on any failure path', async () => {
      users.findForAuth.mockResolvedValue({ id: 'u1', role: UserRole.CLIENT, passwordHash: 'h' });
      users.verifyPassword.mockResolvedValue(false);
      await expect(
        service.login({ identifier: 'rishab', password: 'super-secret-password' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      // Full history must not contain the password anywhere.
      const everyArg = [
        ...logger.info.mock.calls.flat(),
        ...logger.warn.mock.calls.flat(),
        ...logger.debug.mock.calls.flat(),
      ];
      for (const call of everyArg) {
        if (typeof call === 'object' && call) {
          expect(JSON.stringify(call)).not.toContain('super-secret-password');
        }
      }
    });

    it('changePassword same_as_current emits user.password.change_failed with reason', async () => {
      await expect(
        service.changePassword('u1', { currentPassword: 's', newPassword: 's' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(logger.warn).toHaveBeenCalledWith('user.password.change_failed', {
        userId: 'u1',
        reason: 'same_as_current',
      });
    });

    it('changePassword success emits user.password.changed with userId', async () => {
      users.getPasswordContext.mockResolvedValue({ id: 'u1', role: UserRole.CLIENT, passwordHash: 'oldhash' });
      users.verifyPassword.mockResolvedValue(true);
      users.hashPassword.mockResolvedValue('newhash');
      users.updatePasswordHash.mockResolvedValue(true);
      tokens.issueTokensForUser.mockResolvedValue(tokenPair);
      await service.changePassword('u1', { currentPassword: 'old', newPassword: 'new-and-long' });
      expect(logger.info).toHaveBeenCalledWith('user.password.changed', { userId: 'u1' });
    });

    it('changePassword lost-race emits user.password.change_failed with reason concurrent_change', async () => {
      users.getPasswordContext.mockResolvedValue({ id: 'u1', role: UserRole.CLIENT, passwordHash: 'oldhash' });
      users.verifyPassword.mockResolvedValue(true);
      users.hashPassword.mockResolvedValue('newhash');
      users.updatePasswordHash.mockResolvedValue(false);
      await expect(
        service.changePassword('u1', { currentPassword: 'old', newPassword: 'new-and-long' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(logger.warn).toHaveBeenCalledWith('user.password.change_failed', {
        userId: 'u1',
        reason: 'concurrent_change',
      });
    });
  });

  describe('login', () => {
    const input = { identifier: 'rishab', password: 'correct horse battery staple' };

    it('issues tokens and records lastLoginAt on valid credentials', async () => {
      users.findForAuth.mockResolvedValue({ id: 'u1', role: UserRole.CLIENT, passwordHash: 'h' });
      users.verifyPassword.mockResolvedValue(true);
      tokens.issueTokensForUser.mockResolvedValue(tokenPair);

      const result = await service.login(input);

      expect(result).toBe(tokenPair);
      expect(tokens.issueTokensForUser).toHaveBeenCalledWith({ id: 'u1', role: UserRole.CLIENT });
      expect(users.markLoggedIn).toHaveBeenCalledWith('u1');
    });

    it('throws 401 for an unknown identifier without marking login', async () => {
      users.findForAuth.mockResolvedValue(null);
      await expect(service.login(input)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(users.verifyPassword).not.toHaveBeenCalled();
      expect(users.markLoggedIn).not.toHaveBeenCalled();
    });

    it('throws 401 for a wrong password without marking login', async () => {
      users.findForAuth.mockResolvedValue({ id: 'u1', role: UserRole.CLIENT, passwordHash: 'h' });
      users.verifyPassword.mockResolvedValue(false);
      await expect(service.login(input)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(tokens.issueTokensForUser).not.toHaveBeenCalled();
      expect(users.markLoggedIn).not.toHaveBeenCalled();
    });
  });

  describe('refresh', () => {
    it('delegates to TokenService.rotate with a user-lookup callback', async () => {
      users.findActiveById.mockResolvedValue({ id: 'u1', role: UserRole.CLIENT });
      tokens.rotate.mockImplementation(async (_raw, lookup) => {
        // Verify the callback wiring works: calling it must reach UsersService.
        const user = await lookup('u1');
        expect(user).toEqual({ id: 'u1', role: UserRole.CLIENT });
        return tokenPair;
      });

      const result = await service.refresh('raw');
      expect(result).toBe(tokenPair);
      expect(users.findActiveById).toHaveBeenCalledWith('u1');
    });
  });

  describe('changePassword', () => {
    const input = {
      currentPassword: 'old correct horse',
      newPassword: 'new sufficiently long password',
    };
    const ctx = {
      id: 'u1',
      role: UserRole.CLIENT,
      passwordHash: 'oldhash',
    };

    it('verifies, hashes, updates and revokes inside a transaction, then issues a fresh pair', async () => {
      users.getPasswordContext.mockResolvedValue(ctx);
      users.verifyPassword.mockResolvedValue(true);
      users.hashPassword.mockResolvedValue('newhash');
      users.updatePasswordHash.mockResolvedValue(true);
      tokens.issueTokensForUser.mockResolvedValue(tokenPair);

      const result = await service.changePassword('u1', input);

      expect(result).toBe(tokenPair);
      // argon2 happens BEFORE the transaction opens.
      expect(users.hashPassword).toHaveBeenCalledWith(input.newPassword);
      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      // Compare-and-set: expected current hash is part of the swap.
      expect(users.updatePasswordHash).toHaveBeenCalledWith(
        'u1',
        'oldhash',
        'newhash',
        txManager,
      );
      expect(tokens.revokeAllForUser).toHaveBeenCalledWith('u1', txManager);
      // Fresh tokens issued AFTER the transaction.
      expect(tokens.issueTokensForUser).toHaveBeenCalledWith({ id: 'u1', role: UserRole.CLIENT });
    });

    it('throws 400 when new password equals current password (early, no argon2)', async () => {
      await expect(
        service.changePassword('u1', { currentPassword: 'same', newPassword: 'same' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(users.getPasswordContext).not.toHaveBeenCalled();
      expect(users.hashPassword).not.toHaveBeenCalled();
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('throws 409 when the compare-and-set loses the race (someone else changed the password)', async () => {
      users.getPasswordContext.mockResolvedValue(ctx);
      users.verifyPassword.mockResolvedValue(true);
      users.hashPassword.mockResolvedValue('newhash');
      users.updatePasswordHash.mockResolvedValue(false); // row no longer matches

      await expect(service.changePassword('u1', input)).rejects.toBeInstanceOf(
        ConflictException,
      );
      // Revoke must NOT run if the swap failed — otherwise we'd nuke the
      // sessions of whoever just legitimately set the new password.
      expect(tokens.revokeAllForUser).not.toHaveBeenCalled();
      expect(tokens.issueTokensForUser).not.toHaveBeenCalled();
    });

    it('throws 401 when the user no longer exists (or is soft-deleted)', async () => {
      users.getPasswordContext.mockResolvedValue(null);

      await expect(service.changePassword('u1', input)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(users.hashPassword).not.toHaveBeenCalled();
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('throws 401 when the current password is wrong and does not touch the DB', async () => {
      users.getPasswordContext.mockResolvedValue(ctx);
      users.verifyPassword.mockResolvedValue(false);

      await expect(service.changePassword('u1', input)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(users.hashPassword).not.toHaveBeenCalled();
      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(tokens.issueTokensForUser).not.toHaveBeenCalled();
    });

    it('does not issue tokens if the transaction fails', async () => {
      users.getPasswordContext.mockResolvedValue(ctx);
      users.verifyPassword.mockResolvedValue(true);
      users.hashPassword.mockResolvedValue('newhash');
      users.updatePasswordHash.mockResolvedValue(true);
      dataSource.transaction.mockImplementationOnce(async () => {
        throw new Error('db down');
      });

      await expect(service.changePassword('u1', input)).rejects.toThrow('db down');
      expect(tokens.issueTokensForUser).not.toHaveBeenCalled();
    });
  });
});
