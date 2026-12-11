import {
  ONBOARDING_MILESTONE_KEYS,
  type OnboardingMilestoneKey,
  type OnboardingProgressResponseDto,
} from '@sigoa/shared';
import type { DashboardClock } from '../domain/ports/clock.js';
import type { OnboardingGrantsReader } from '../domain/ports/onboarding-grants-reader.js';
import type { OnboardingProgressReader } from '../domain/ports/onboarding-progress-reader.js';
import {
  resolveVisibleMilestones,
  toMilestoneDto,
} from '../domain/policies/onboarding-milestones.js';

export interface GetOnboardingProgressDependencies {
  readonly grantsReader: OnboardingGrantsReader;
  readonly progressReader: OnboardingProgressReader;
  readonly clock: DashboardClock;
}

export interface GetOnboardingProgressCommand {
  readonly actorId: string;
}

/**
 * Avance de «Primeros pasos» (HU-095, D6). Consulta de solo lectura: el filtro es por los permisos
 * y el alcance del propio actor (no hay 403: sin permisos relevantes la lista queda vacía). No abre
 * transacción ni audita, igual que el dashboard.
 */
export class GetOnboardingProgressUseCase {
  constructor(private readonly deps: GetOnboardingProgressDependencies) {}

  async execute(command: GetOnboardingProgressCommand): Promise<OnboardingProgressResponseDto> {
    const { grantsReader, progressReader, clock } = this.deps;

    const grants = await grantsReader.listGrants(command.actorId);
    const keys = resolveVisibleMilestones(grants);
    if (keys.length === 0) {
      return { milestones: [] };
    }

    const today = clock.today();
    const counts = await progressReader.count({
      keys,
      actorId: command.actorId,
      today,
      year: Number(today.slice(0, 4)),
    });

    const order = new Map<OnboardingMilestoneKey, number>(
      ONBOARDING_MILESTONE_KEYS.map((key, index) => [key, index]),
    );
    const milestones = keys
      .filter((key) => counts.has(key))
      .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
      .map((key) => toMilestoneDto(key, counts.get(key) ?? 0));

    return { milestones };
  }
}
