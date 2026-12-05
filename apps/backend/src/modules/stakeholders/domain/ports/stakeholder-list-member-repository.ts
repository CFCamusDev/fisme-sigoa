import type { StakeholderListMember } from '../entities/stakeholder-list-member.js';

export interface StakeholderListMemberRepository {
  add(member: StakeholderListMember): Promise<void>;
  addMany(members: readonly StakeholderListMember[]): Promise<void>;
  findById(id: string): Promise<StakeholderListMember | null>;
  findByRepresentativeDni(
    listId: string,
    representativeDni: string,
  ): Promise<StakeholderListMember | null>;
  updateRepresentative(member: StakeholderListMember): Promise<void>;
  listByListId(listId: string): Promise<StakeholderListMember[]>;
}
