import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditChainVerification } from '../../../shared/audit/audit-chain-verifier.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { AuditAccessChecker } from '../domain/ports/audit-access-checker.js';
import {
  VerifyAuditIntegrityUseCase,
  type AuditChainVerifierPort,
} from './verify-audit-integrity.js';

const NOW = new Date('2026-12-10T15:00:00.000Z');

function build(result: AuditChainVerification = { valid: true, checked: 5 }) {
  const accessChecker = mock<AuditAccessChecker>();
  const chainVerifier = mock<AuditChainVerifierPort>();
  accessChecker.assertAllowed.mockResolvedValue(undefined);
  chainVerifier.verify.mockResolvedValue(result);
  const useCase = new VerifyAuditIntegrityUseCase({ accessChecker, chainVerifier, now: () => NOW });
  return { accessChecker, chainVerifier, useCase };
}

describe('VerifyAuditIntegrityUseCase (HU-071, RS-042)', () => {
  it('reports an intact chain', async () => {
    const { useCase } = build();

    await expect(useCase.execute({ actorId: 'admin-1' })).resolves.toEqual({
      valid: true,
      checked: 5,
      verifiedAt: NOW.toISOString(),
      firstInvalid: null,
    });
  });

  it('reports an intact empty chain', async () => {
    const { useCase } = build({ valid: true, checked: 0 });

    await expect(useCase.execute({ actorId: 'admin-1' })).resolves.toMatchObject({
      valid: true,
      checked: 0,
      firstInvalid: null,
    });
  });

  it.each(['SEQUENCE_GAP', 'PREVIOUS_HASH_MISMATCH', 'HASH_MISMATCH', 'HEAD_MISMATCH'] as const)(
    'reports the first altered record (%s)',
    async (reason) => {
      const { useCase } = build({
        valid: false,
        checked: 41,
        firstInvalid: { sequence: 9007199254740993n, reason },
      });

      await expect(useCase.execute({ actorId: 'admin-1' })).resolves.toEqual({
        valid: false,
        checked: 41,
        verifiedAt: NOW.toISOString(),
        firstInvalid: { sequence: '9007199254740993', reason },
      });
    },
  );

  it('denies access without auditoria.ver and does not scan the chain', async () => {
    const { accessChecker, chainVerifier, useCase } = build();
    accessChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(useCase.execute({ actorId: 'u-2' })).rejects.toBeInstanceOf(ForbiddenError);
    expect(accessChecker.assertAllowed).toHaveBeenCalledWith(
      expect.objectContaining({ permission: 'auditoria.ver', scope: 'GLOBAL' }),
    );
    expect(chainVerifier.verify).not.toHaveBeenCalled();
  });

  it('shares one verification among concurrent calls', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { chainVerifier, useCase } = build();
      let release!: (value: AuditChainVerification) => void;
      chainVerifier.verify.mockReturnValue(
        new Promise<AuditChainVerification>((resolve) => {
          release = resolve;
        }),
      );

      const calls = Array.from({ length: 10 }, () => useCase.execute({ actorId: 'admin-1' }));
      // Deja que todas las llamadas superen la verificación de permiso y se unan al vuelo.
      await new Promise((resolve) => setImmediate(resolve));
      release({ valid: true, checked: 7 });
      const results = await Promise.all(calls);

      expect(chainVerifier.verify).toHaveBeenCalledTimes(1);
      expect(new Set(results.map((result) => result.verifiedAt)).size).toBe(1);
      expect(results.every((result) => result.valid && result.checked === 7)).toBe(true);
    }
  });

  it('releases the in-flight verification after an error', async () => {
    const { chainVerifier, useCase } = build();
    chainVerifier.verify.mockRejectedValueOnce(new Error('database unavailable'));

    await expect(useCase.execute({ actorId: 'admin-1' })).rejects.toThrow('database unavailable');
    await expect(useCase.execute({ actorId: 'admin-1' })).resolves.toMatchObject({ valid: true });
    expect(chainVerifier.verify).toHaveBeenCalledTimes(2);
  });

  it('starts a new verification after the previous one finished', async () => {
    const { chainVerifier, useCase } = build();

    await useCase.execute({ actorId: 'admin-1' });
    await useCase.execute({ actorId: 'admin-1' });

    expect(chainVerifier.verify).toHaveBeenCalledTimes(2);
  });
});
