import { describe, expect, it } from 'vitest';
import type { StakeholderListMember } from '../domain/entities/stakeholder-list-member.js';
import { mapStakeholderListMemberToDto } from './stakeholder-list-dto.js';

describe('mapStakeholderListMemberToDto (HU-096, INC-1)', () => {
  const now = new Date('2026-12-10T10:00:00.000Z');
  const baseMember: StakeholderListMember = {
    id: 'mem-1',
    listId: 'list-1',
    stakeholderId: 'stk-1',
    fullName: 'Tech Amazonas SAC',
    institution: 'Tech Amazonas SAC',
    ruc: '20123456789',
    sector: 'Tecnologia',
    representative: 'Carlos Mendoza',
    representativeDni: '70000001',
    activity: null,
    email: 'contacto@techamazonas.example.test',
    mobile: '987654321',
    position: 'Gerente',
    graduationYear: null,
    cycle: null,
    createdBy: 'user-1',
    updatedBy: null,
    createdAt: now,
    updatedAt: now,
  };

  it('returns the dni for employer lists only', () => {
    const employerDto = mapStakeholderListMemberToDto(baseMember, 'EMPLOYER');
    const graduateDto = mapStakeholderListMemberToDto(baseMember, 'GRADUATE');

    expect(employerDto.representativeDni).toBe('70000001');
    expect(employerDto.missingRepresentativeDni).toBe(false);
    expect(graduateDto.representativeDni).toBeNull();
  });

  it('keeps null when the dni is missing', () => {
    const employerWithoutDni = mapStakeholderListMemberToDto(
      { ...baseMember, representativeDni: null },
      'EMPLOYER',
    );

    expect(employerWithoutDni.representativeDni).toBeNull();
    expect(employerWithoutDni.missingRepresentativeDni).toBe(true);
  });
});
