import type { StakeholderListMemberDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { NotFoundError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  DuplicateRepresentativeDniError,
  InvalidStakeholderListDataError,
  StakeholderListNotFoundError,
} from '../domain/errors/index.js';
import { assertRepresentativeDni } from '../domain/policies/representative-dni.js';
import type { StakeholderListMemberRepository } from '../domain/ports/stakeholder-list-member-repository.js';
import type { StakeholderListRepository } from '../domain/ports/stakeholder-list-repository.js';
import type { StakeholderPermissionChecker } from '../domain/ports/stakeholder-permission-checker.js';
import type { EditListMemberRepresentativeCommand } from './edit-list-member-representative.types.js';
import { buildStakeholderListMemberDto } from './stakeholder-list-dto.js';

export interface EditListMemberRepresentativeDependencies {
  readonly stakeholderListRepository: StakeholderListRepository;
  readonly stakeholderListMemberRepository: StakeholderListMemberRepository;
  readonly permissionChecker: StakeholderPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Actualiza el nombre y el DNI del representante de un miembro de lista de Empleadores
 * y registra la auditoría sin exponer el DNI completo (HU-091, CA1, CA2, CA5, RS-020).
 */
export class EditListMemberRepresentativeUseCase {
  constructor(private readonly deps: EditListMemberRepresentativeDependencies) {}

  async execute(command: EditListMemberRepresentativeCommand): Promise<StakeholderListMemberDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'constituyente.editar',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const list = await this.deps.stakeholderListRepository.findById(command.listId);
      if (!list) {
        throw new StakeholderListNotFoundError();
      }

      const member = await this.deps.stakeholderListMemberRepository.findById(command.memberId);
      if (!member || member.listId !== list.id) {
        throw new NotFoundError('El miembro no pertenece a la lista indicada.');
      }

      const representativeDni = assertRepresentativeDni(list.type, command.representativeDni, {
        required: true,
      });
      if (representativeDni === null) {
        throw new InvalidStakeholderListDataError(
          'El DNI del representante es obligatorio para instituciones de Empleadores.',
          [
            {
              path: 'representativeDni',
              message: 'El DNI del representante es obligatorio para instituciones de Empleadores.',
            },
          ],
        );
      }

      const representative = command.representative.trim();
      if (representative === '') {
        throw new InvalidStakeholderListDataError('El nombre del representante es obligatorio.', [
          {
            path: 'representative',
            message: 'El nombre del representante es obligatorio.',
          },
        ]);
      }

      const existingByDni = await this.deps.stakeholderListMemberRepository.findByRepresentativeDni(
        list.id,
        representativeDni,
      );
      if (existingByDni && existingByDni.id !== member.id) {
        throw new DuplicateRepresentativeDniError();
      }

      const before = member.snapshot();
      const updated = member.withRepresentative({
        representative,
        representativeDni,
      });

      await this.deps.stakeholderListMemberRepository.updateRepresentative(updated);

      await this.deps.auditLogger.log({
        action: 'UPDATE',
        entity: 'StakeholderListMember',
        entityId: updated.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before,
        after: updated.snapshot(),
      });

      return buildStakeholderListMemberDto(updated, list.type);
    });
  }
}
