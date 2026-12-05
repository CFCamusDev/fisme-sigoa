import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError, NotFoundError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { StakeholderList } from '../domain/entities/stakeholder-list.js';
import { StakeholderListMember } from '../domain/entities/stakeholder-list-member.js';
import { Stakeholder } from '../domain/entities/stakeholder.js';
import {
  DuplicateRepresentativeDniError,
  InvalidStakeholderListDataError,
  StakeholderListNotFoundError,
} from '../domain/errors/index.js';
import type { StakeholderListMemberRepository } from '../domain/ports/stakeholder-list-member-repository.js';
import type { StakeholderListRepository } from '../domain/ports/stakeholder-list-repository.js';
import type { StakeholderPermissionChecker } from '../domain/ports/stakeholder-permission-checker.js';
import { EditListMemberRepresentativeUseCase } from './edit-list-member-representative.js';

const NOW = new Date('2026-12-04T12:00:00.000Z');

function makeEmployerList(id = 'list-emp') {
  return StakeholderList.create({
    id,
    programId: 'prog-1',
    type: 'EMPLOYER',
    year: 2027,
    actorId: 'user-1',
    now: NOW,
  });
}

function makeEmployerMember(
  list: StakeholderList,
  overrides: { id?: string; representativeDni?: string | null } = {},
) {
  const company = Stakeholder.register({
    id: 'stk-emp-1',
    kind: 'INSTITUTION',
    fullName: 'Tech Amazonas SAC',
    ruc: '20123456789',
    sector: 'Tecnologia',
    position: 'Gerencia TI',
    email: 'contacto@techamazonas.test',
    mobile: '987654321',
    actorId: 'user-1',
    now: NOW,
  });
  return StakeholderListMember.create({
    id: overrides.id ?? 'mem-1',
    list,
    stakeholder: company,
    details: {
      representative: 'Carlos Mendoza',
      representativeDni: overrides.representativeDni ?? null,
    },
    actorId: 'user-1',
    now: NOW,
  });
}

describe('EditListMemberRepresentativeUseCase (HU-091, T-091-05, T-091-14)', () => {
  let stakeholderListRepository: MockProxy<StakeholderListRepository>;
  let stakeholderListMemberRepository: MockProxy<StakeholderListMemberRepository>;
  let permissionChecker: MockProxy<StakeholderPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: MockProxy<AuditLogger>;
  let useCase: EditListMemberRepresentativeUseCase;

  beforeEach(() => {
    stakeholderListRepository = mock<StakeholderListRepository>();
    stakeholderListMemberRepository = mock<StakeholderListMemberRepository>();
    permissionChecker = mock<StakeholderPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = mock<AuditLogger>();
    unitOfWork.run.mockImplementation(async (work) => work());

    useCase = new EditListMemberRepresentativeUseCase({
      stakeholderListRepository,
      stakeholderListMemberRepository,
      permissionChecker,
      unitOfWork,
      auditLogger,
    });
  });

  it('saves the representative name and dni together and audits masked dni', async () => {
    const list = makeEmployerList();
    const member = makeEmployerMember(list);

    stakeholderListRepository.findById.mockResolvedValueOnce(list);
    stakeholderListMemberRepository.findById.mockResolvedValueOnce(member);
    stakeholderListMemberRepository.findByRepresentativeDni.mockResolvedValueOnce(null);

    const dto = await useCase.execute({
      listId: list.id,
      memberId: member.id,
      representative: '  María Paredes  ',
      representativeDni: '70000078',
      actorId: 'user-1',
      ip: '10.0.0.1',
    });

    expect(dto.representative).toBe('María Paredes');
    expect(dto.missingRepresentativeDni).toBe(false);
    expect(stakeholderListMemberRepository.updateRepresentative).toHaveBeenCalledTimes(1);
    expect(auditLogger.log).toHaveBeenCalledTimes(1);
    const auditPayload = auditLogger.log.mock.calls[0]?.[0];
    expect(auditPayload).toMatchObject({
      action: 'UPDATE',
      entity: 'StakeholderListMember',
      entityId: member.id,
      before: { representative: 'Carlos Mendoza', representativeDniMasked: null },
      after: { representative: 'María Paredes', representativeDniMasked: '******78' },
    });
    expect(JSON.stringify(auditPayload)).not.toContain('70000078');
  });

  it('rejects when permission is denied', async () => {
    permissionChecker.assertAllowed.mockRejectedValueOnce(new ForbiddenError());

    await expect(
      useCase.execute({
        listId: 'list-emp',
        memberId: 'mem-1',
        representative: 'María Paredes',
        representativeDni: '70000078',
        actorId: 'user-no-perm',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(stakeholderListRepository.findById).not.toHaveBeenCalled();
  });

  it('rejects when list is missing or member belongs to another list', async () => {
    stakeholderListRepository.findById.mockResolvedValueOnce(null);
    await expect(
      useCase.execute({
        listId: 'missing-list',
        memberId: 'mem-1',
        representative: 'María Paredes',
        representativeDni: '70000078',
        actorId: 'user-1',
      }),
    ).rejects.toBeInstanceOf(StakeholderListNotFoundError);

    const targetList = makeEmployerList('list-target');
    const otherList = makeEmployerList('list-other');
    const foreignMember = makeEmployerMember(otherList, { id: 'mem-foreign' });

    stakeholderListRepository.findById.mockResolvedValueOnce(targetList);
    stakeholderListMemberRepository.findById.mockResolvedValueOnce(foreignMember);

    await expect(
      useCase.execute({
        listId: targetList.id,
        memberId: foreignMember.id,
        representative: 'María Paredes',
        representativeDni: '70000078',
        actorId: 'user-1',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects non-employer lists', async () => {
    const teacherList = StakeholderList.create({
      id: 'list-teacher',
      programId: 'prog-1',
      type: 'TEACHER',
      year: 2027,
      actorId: 'user-1',
      now: NOW,
    });
    const member = StakeholderListMember.reconstitute({
      id: 'mem-t',
      listId: teacherList.id,
      stakeholderId: 'stk-t',
      fullName: 'Docente Uno',
      institution: null,
      ruc: null,
      sector: null,
      representative: null,
      representativeDni: null,
      activity: null,
      email: 'doc@untrm.test',
      mobile: '987654321',
      position: null,
      graduationYear: null,
      cycle: null,
      createdBy: 'user-1',
      createdAt: NOW,
    });

    stakeholderListRepository.findById.mockResolvedValueOnce(teacherList);
    stakeholderListMemberRepository.findById.mockResolvedValueOnce(member);

    await expect(
      useCase.execute({
        listId: teacherList.id,
        memberId: member.id,
        representative: 'María Paredes',
        representativeDni: '70000078',
        actorId: 'user-1',
      }),
    ).rejects.toBeInstanceOf(InvalidStakeholderListDataError);
  });

  it('rejects a duplicate representative dni belonging to another member and allows keeping own dni', async () => {
    const list = makeEmployerList();
    const member = makeEmployerMember(list, { id: 'mem-1', representativeDni: '70000078' });
    const otherMember = makeEmployerMember(list, { id: 'mem-2', representativeDni: '70000099' });

    stakeholderListRepository.findById.mockResolvedValueOnce(list);
    stakeholderListMemberRepository.findById.mockResolvedValueOnce(member);
    stakeholderListMemberRepository.findByRepresentativeDni.mockResolvedValueOnce(otherMember);

    await expect(
      useCase.execute({
        listId: list.id,
        memberId: member.id,
        representative: 'María Paredes',
        representativeDni: '70000099',
        actorId: 'user-1',
      }),
    ).rejects.toBeInstanceOf(DuplicateRepresentativeDniError);

    stakeholderListRepository.findById.mockResolvedValueOnce(list);
    stakeholderListMemberRepository.findById.mockResolvedValueOnce(member);
    stakeholderListMemberRepository.findByRepresentativeDni.mockResolvedValueOnce(member);

    const dto = await useCase.execute({
      listId: list.id,
      memberId: member.id,
      representative: 'Carlos Mendoza Actualizado',
      representativeDni: '70000078',
      actorId: 'user-1',
    });
    expect(dto.representative).toBe('Carlos Mendoza Actualizado');
    expect(dto.missingRepresentativeDni).toBe(false);
  });
});
