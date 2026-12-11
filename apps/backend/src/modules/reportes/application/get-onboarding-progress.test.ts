import type { OnboardingMilestoneKey } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { DashboardClock } from '../domain/ports/clock.js';
import type { OnboardingGrantsReader } from '../domain/ports/onboarding-grants-reader.js';
import type { OnboardingProgressReader } from '../domain/ports/onboarding-progress-reader.js';
import { GetOnboardingProgressUseCase } from './get-onboarding-progress.js';

function build(
  grants: readonly { code: string; scope: 'GLOBAL' | 'OWN' }[],
  counts: Partial<Record<OnboardingMilestoneKey, number>> = {},
) {
  const grantsReader = mock<OnboardingGrantsReader>();
  const progressReader = mock<OnboardingProgressReader>();
  const clock: DashboardClock = {
    now: () => new Date('2026-12-10T15:00:00.000Z'),
    today: () => '2026-12-10',
  };
  grantsReader.listGrants.mockResolvedValue(grants);
  progressReader.count.mockImplementation(async ({ keys }) => {
    const map = new Map<OnboardingMilestoneKey, number>();
    for (const key of keys) {
      const value = counts[key];
      if (value !== undefined) {
        map.set(key, value);
      }
    }
    return map;
  });
  return {
    grantsReader,
    progressReader,
    useCase: new GetOnboardingProgressUseCase({ grantsReader, progressReader, clock }),
  };
}

describe('GetOnboardingProgressUseCase (HU-095)', () => {
  it('returns the ordered milestones with done and count', async () => {
    const { useCase } = build(
      [
        { code: 'parametro.ver', scope: 'GLOBAL' },
        { code: 'instrumento.aprobar', scope: 'GLOBAL' },
      ],
      { SEMESTER_CURRENT: 1, PARAMETERS_CURRENT: 0, RESPONSE_SCALE: 2, INSTRUMENTS_PENDING: 3 },
    );

    const result = await useCase.execute({ actorId: 'u1' });

    expect(result.milestones).toEqual([
      { key: 'SEMESTER_CURRENT', done: true },
      { key: 'PARAMETERS_CURRENT', done: false },
      { key: 'RESPONSE_SCALE', done: true },
      { key: 'INSTRUMENTS_PENDING', done: false, count: 3 },
    ]);
  });

  it('returns an empty list without relevant permissions', async () => {
    const { useCase } = build([{ code: 'reporte.ver', scope: 'OWN' }]);

    await expect(useCase.execute({ actorId: 'u1' })).resolves.toEqual({ milestones: [] });
  });

  it('does not call the reader for a user without grants', async () => {
    const { useCase, progressReader } = build([]);

    await useCase.execute({ actorId: 'u1' });

    expect(progressReader.count).not.toHaveBeenCalled();
  });

  it('asks the reader only for the visible keys with the actor, today and the year', async () => {
    const { useCase, progressReader } = build([{ code: 'resultado.ver', scope: 'GLOBAL' }]);

    await useCase.execute({ actorId: 'u9' });

    expect(progressReader.count).toHaveBeenCalledTimes(1);
    expect(progressReader.count).toHaveBeenCalledWith({
      keys: ['UNMET_WITHOUT_ACTION', 'RESULTS_AVAILABLE'],
      actorId: 'u9',
      today: '2026-12-10',
      year: 2026,
    });
  });

  it('omits a milestone the reader does not apply to the actor', async () => {
    const { useCase } = build([{ code: 'accion_mejora.ver', scope: 'OWN' }]);

    await expect(useCase.execute({ actorId: 'u1' })).resolves.toEqual({ milestones: [] });
  });

  it('keeps own milestones only for an own-scope actor', async () => {
    const { useCase } = build([{ code: 'instrumento.editar', scope: 'OWN' }], {
      MY_OFFERING: 2,
      MY_INSTRUMENT_SENT: 0,
      MY_INSTRUMENT_APPROVED: 0,
      MY_MEASUREMENT_SENT: 0,
      MY_MEASUREMENT_REVIEWED: 0,
    });

    const result = await useCase.execute({ actorId: 'u1' });

    expect(result.milestones.map((milestone) => milestone.key)).toEqual([
      'MY_OFFERING',
      'MY_INSTRUMENT_SENT',
      'MY_INSTRUMENT_APPROVED',
      'MY_MEASUREMENT_SENT',
      'MY_MEASUREMENT_REVIEWED',
    ]);
    expect(result.milestones[0]).toEqual({ key: 'MY_OFFERING', done: true, count: 2 });
  });
});
