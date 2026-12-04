import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import { Session } from '../domain/entities/session.js';
import { SessionEvidence } from '../domain/entities/session-evidence.js';
import { SessionNotFoundError } from '../domain/errors/index.js';
import type {
  SessionEvidenceFreezeChecker,
  SessionEvidenceRepository,
  SessionPermissionChecker,
  SessionRepository,
} from '../domain/ports/index.js';
import { ListSessionEvidencesUseCase } from './list-session-evidences.js';

const NOW = new Date('2026-12-02T15:00:00.000Z');

function makeSession() {
  return Session.rehydrate({
    id: 'sess-1',
    stakeholderType: 'EMPLOYER',
    stakeholderListId: null,
    sessionDate: '2026-12-10',
    startTime: '10:00',
    modality: 'IN_PERSON',
    meetingUrl: null,
    recordingUrl: null,
    executionIds: ['exec-1'],
    createdBy: 'user-1',
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
  });
}

function harness() {
  const sessionRepository = mock<SessionRepository>();
  sessionRepository.findById.mockResolvedValue(makeSession());
  const evidenceRepository = mock<SessionEvidenceRepository>();
  evidenceRepository.listBySession.mockResolvedValue([]);
  const freezeChecker = mock<Pick<SessionEvidenceFreezeChecker, 'findFrozenIds'>>();
  freezeChecker.findFrozenIds.mockResolvedValue(new Set());
  const permissionChecker = mock<SessionPermissionChecker>();
  permissionChecker.assertAllowed.mockResolvedValue(undefined);
  const useCase = new ListSessionEvidencesUseCase({
    sessionRepository,
    evidenceRepository,
    freezeChecker,
    permissionChecker,
  });
  return { useCase, sessionRepository, evidenceRepository, freezeChecker, permissionChecker };
}

describe('ListSessionEvidencesUseCase', () => {
  it('returns an empty list for a session without evidences', async () => {
    const { useCase, permissionChecker } = harness();

    await expect(useCase.execute({ actorId: 'user-2', sessionId: 'sess-1' })).resolves.toEqual({
      items: [],
    });
    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'user-2',
      permission: 'sesion.ver',
      scope: 'GLOBAL',
    });
  });

  it('returns the evidences as dtos', async () => {
    const { useCase, evidenceRepository } = harness();
    evidenceRepository.listBySession.mockResolvedValue([
      SessionEvidence.create({
        id: 'ev-1',
        sessionId: 'sess-1',
        kind: 'PDF',
        file: {
          provider: 'memory',
          publicId: 'session-evidences/a',
          url: 'https://files.example.test/a.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 100,
          sha256: 'c'.repeat(64),
        },
        fileName: 'acta.pdf',
        description: 'Lista firmada',
        uploadedBy: 'user-1',
        createdAt: NOW,
      }),
    ]);

    const response = await useCase.execute({ actorId: 'user-2', sessionId: 'sess-1' });

    expect(response.items).toHaveLength(1);
    expect(response.items[0]).toMatchObject({ id: 'ev-1', kind: 'PDF', fileName: 'acta.pdf' });
  });

  it('marks an evidence as frozen when it is linked to minutes under review or signed (INC-3)', async () => {
    const { useCase, evidenceRepository, freezeChecker } = harness();
    evidenceRepository.listBySession.mockResolvedValue([
      SessionEvidence.create({
        id: 'ev-frozen',
        sessionId: 'sess-1',
        kind: 'PHOTO',
        file: {
          provider: 'memory',
          publicId: 'session-evidences/f',
          url: 'https://files.example.test/f.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 100,
          sha256: 'a'.repeat(64),
        },
        fileName: 'foto.jpg',
        description: 'Foto congelada',
        uploadedBy: 'user-1',
        createdAt: NOW,
      }),
      SessionEvidence.createLink({
        id: 'ev-link',
        sessionId: 'sess-1',
        url: 'https://meet.example.test/1',
        description: 'Enlace libre',
        uploadedBy: 'user-1',
        createdAt: NOW,
      }),
    ]);
    freezeChecker.findFrozenIds.mockResolvedValue(new Set(['ev-frozen']));

    const response = await useCase.execute({ actorId: 'user-2', sessionId: 'sess-1' });

    expect(response.items.map((item) => [item.id, item.frozen])).toEqual([
      ['ev-frozen', true],
      ['ev-link', false],
    ]);
  });

  it('denies the read without sesion.ver and does not touch the repositories', async () => {
    const { useCase, permissionChecker, sessionRepository } = harness();
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({ actorId: 'user-2', sessionId: 'sess-1' }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(sessionRepository.findById).not.toHaveBeenCalled();
  });

  it('fails when the session does not exist', async () => {
    const { useCase, sessionRepository } = harness();
    sessionRepository.findById.mockResolvedValue(null);

    await expect(useCase.execute({ actorId: 'user-2', sessionId: 'x' })).rejects.toBeInstanceOf(
      SessionNotFoundError,
    );
  });
});
