import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { StakeholderListMember } from '../../domain/entities/stakeholder-list-member.js';
import {
  DuplicateListMemberError,
  DuplicateRepresentativeDniError,
} from '../../domain/errors/index.js';
import type { StakeholderListMemberRepository } from '../../domain/ports/stakeholder-list-member-repository.js';
import { mapPrismaStakeholderListMemberRowToDomain } from './prisma-stakeholder-list-member-mapper.js';

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { code?: string }).code === 'P2002';
}

function isRepresentativeDniViolation(error: unknown): boolean {
  const { meta, message } = error as { meta?: unknown; message?: string };
  return `${JSON.stringify(meta ?? {})} ${message ?? ''}`.includes('representativeDni');
}

function mapUniqueViolation(error: unknown): Error {
  if (isRepresentativeDniViolation(error)) {
    return new DuplicateRepresentativeDniError();
  }
  return new DuplicateListMemberError();
}

function toCreateInput(member: StakeholderListMember) {
  return {
    id: member.id,
    listId: member.listId,
    stakeholderId: member.stakeholderId,
    fullName: member.fullName,
    institution: member.institution,
    ruc: member.ruc,
    sector: member.sector,
    representative: member.representative,
    representativeDni: member.representativeDni,
    activity: member.activity,
    email: member.email,
    mobile: member.mobile,
    position: member.position,
    graduationYear: member.graduationYear,
    cycle: member.cycle,
    createdBy: member.createdBy,
    createdAt: member.createdAt,
  };
}

export class PrismaStakeholderListMemberRepository implements StakeholderListMemberRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async add(member: StakeholderListMember): Promise<void> {
    try {
      await this.dbProvider.get().stakeholderListMember.create({
        data: toCreateInput(member),
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw mapUniqueViolation(error);
      }
      throw error;
    }
  }

  async addMany(members: readonly StakeholderListMember[]): Promise<void> {
    if (members.length === 0) {
      return;
    }

    try {
      await this.dbProvider.get().stakeholderListMember.createMany({
        data: members.map(toCreateInput),
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw mapUniqueViolation(error);
      }
      throw error;
    }
  }

  async findById(id: string): Promise<StakeholderListMember | null> {
    const row = await this.dbProvider.get().stakeholderListMember.findUnique({
      where: { id },
    });
    return row ? mapPrismaStakeholderListMemberRowToDomain(row) : null;
  }

  async findByRepresentativeDni(
    listId: string,
    representativeDni: string,
  ): Promise<StakeholderListMember | null> {
    const row = await this.dbProvider.get().stakeholderListMember.findUnique({
      where: {
        listId_representativeDni: {
          listId,
          representativeDni,
        },
      },
    });
    return row ? mapPrismaStakeholderListMemberRowToDomain(row) : null;
  }

  async updateRepresentative(member: StakeholderListMember): Promise<void> {
    try {
      await this.dbProvider.get().stakeholderListMember.update({
        where: { id: member.id },
        data: {
          representative: member.representative,
          representativeDni: member.representativeDni,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw mapUniqueViolation(error);
      }
      throw error;
    }
  }

  async listByListId(listId: string): Promise<StakeholderListMember[]> {
    const rows = await this.dbProvider.get().stakeholderListMember.findMany({
      where: { listId },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    });
    return rows.map(mapPrismaStakeholderListMemberRowToDomain);
  }
}
