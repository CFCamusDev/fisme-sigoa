import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { AuditAccessChecker } from '../domain/ports/audit-access-checker.js';
import type { AuditLabelReader } from '../domain/ports/audit-label-reader.js';
import { SearchAuditActorsUseCase } from './search-audit-actors.js';

describe('SearchAuditActorsUseCase (HU-096, INC-1)', () => {
  it('checks auditoria.ver GLOBAL and returns actor id and name only', async () => {
    const accessChecker = mock<AuditAccessChecker>();
    const labelReader = mock<AuditLabelReader>();
    accessChecker.assertAllowed.mockResolvedValue(undefined);
    labelReader.searchActors.mockResolvedValue([
      { id: 'system', name: 'Sistema' },
      { id: 'user-1', name: 'Carlos Pérez' },
    ]);

    const useCase = new SearchAuditActorsUseCase({ accessChecker, labelReader });
    const result = await useCase.execute({
      actorId: 'admin-1',
      search: 'Carlos',
      limit: 20,
      meta: { method: 'GET', route: '/auditoria/actores' },
    });

    expect(accessChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'admin-1',
      permission: 'auditoria.ver',
      scope: 'GLOBAL',
      meta: { method: 'GET', route: '/auditoria/actores' },
    });
    expect(labelReader.searchActors).toHaveBeenCalledWith({ search: 'Carlos', limit: 20 });
    expect(result).toEqual({
      items: [
        { id: 'system', name: 'Sistema' },
        { id: 'user-1', name: 'Carlos Pérez' },
      ],
    });
  });

  it('rejects when accessChecker denies permission', async () => {
    const accessChecker = mock<AuditAccessChecker>();
    const labelReader = mock<AuditLabelReader>();
    accessChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    const useCase = new SearchAuditActorsUseCase({ accessChecker, labelReader });

    await expect(useCase.execute({ actorId: 'doc-1', limit: 20 })).rejects.toThrow(ForbiddenError);
    expect(labelReader.searchActors).not.toHaveBeenCalled();
  });
});
