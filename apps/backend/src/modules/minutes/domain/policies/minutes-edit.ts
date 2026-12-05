import { MinutesContribution } from '../entities/minutes-contribution.js';
import type { Minutes } from '../entities/minutes.js';
import { InvalidMinutesDataError } from '../errors/invalid-minutes-data-error.js';

export const MAX_AGENDA_POINTS = 50;
export const MAX_AGENDA_ITEM_LENGTH = 500;
export const MAX_CONTRIBUTIONS = 200;
const MAX_TARGET_TITLE_LENGTH = 200;

/** OE o AG del catálogo vigente al que puede apuntar un aporte nuevo. */
export interface MinutesCatalogTarget {
  readonly kind: 'OE' | 'AG';
  readonly code: string;
  readonly title: string;
}

/** Aporte existente (solo cambia su texto) o aporte nuevo sobre un OE o AG. */
export type MinutesContributionEdit =
  | { readonly id: string; readonly text: string }
  | { readonly kind: 'OE' | 'AG'; readonly code: string; readonly text: string };

export interface MinutesEditInput {
  readonly agenda: readonly string[];
  readonly contributions: readonly MinutesContributionEdit[];
}

export interface ApplyMinutesEditParams {
  readonly minutes: Minutes;
  readonly existing: readonly MinutesContribution[];
  readonly edit: MinutesEditInput;
  readonly targets: readonly MinutesCatalogTarget[];
  readonly actorId: string;
  readonly now: Date;
  readonly idGenerator: () => string;
}

export interface AppliedMinutesEdit {
  readonly minutes: Minutes;
  readonly contributions: readonly MinutesContribution[];
}

function validateAgenda(agenda: readonly string[]): string[] {
  if (agenda.length > MAX_AGENDA_POINTS) {
    throw new InvalidMinutesDataError(
      `La agenda no puede tener más de ${MAX_AGENDA_POINTS} puntos.`,
    );
  }
  return agenda.map((item) => {
    const trimmed = item.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_AGENDA_ITEM_LENGTH) {
      throw new InvalidMinutesDataError(
        `Cada punto de la agenda debe tener entre 1 y ${MAX_AGENDA_ITEM_LENGTH} caracteres.`,
      );
    }
    return trimmed;
  });
}

function targetKey(kind: string, code: string | null): string {
  return `${kind}:${code ?? ''}`;
}

/**
 * Aplica la edición de un acta en Borrador (RF-043): reemplaza la agenda y los aportes. Solo toca
 * `agenda`; `general`, `attendees` y `results` se conservan siempre (CA2). Los aportes existentes
 * solo cambian su texto; los de pregunta abierta no se quitan; los nuevos son OE o AG del catálogo.
 */
export function applyMinutesEdit(params: ApplyMinutesEditParams): AppliedMinutesEdit {
  const { minutes, existing, edit, targets, actorId, now, idGenerator } = params;

  const agenda = validateAgenda(edit.agenda);
  if (edit.contributions.length > MAX_CONTRIBUTIONS) {
    throw new InvalidMinutesDataError(
      `El acta no puede tener más de ${MAX_CONTRIBUTIONS} aportes.`,
    );
  }

  const existingById = new Map(existing.map((contribution) => [contribution.id, contribution]));
  const usedIds = new Set<string>();
  const usedKeys = new Set<string>();
  const contributions: MinutesContribution[] = [];

  edit.contributions.forEach((item, index) => {
    const order = index + 1;
    if ('id' in item) {
      const current = existingById.get(item.id);
      if (!current) {
        throw new InvalidMinutesDataError('Uno de los aportes no pertenece a esta acta.');
      }
      if (usedIds.has(current.id)) {
        throw new InvalidMinutesDataError('Un aporte aparece más de una vez.');
      }
      usedIds.add(current.id);
      if (current.kind !== 'OPEN_QUESTION') {
        registerKey(usedKeys, current.kind, current.code);
      }
      contributions.push(
        MinutesContribution.create({
          id: current.id,
          minutesId: current.minutesId,
          kind: current.kind,
          code: current.code,
          heading: current.heading,
          text: item.text,
          order,
          createdBy: current.createdBy,
          createdAt: current.createdAt,
        }),
      );
      return;
    }

    const target = targets.find(
      (candidate) => candidate.kind === item.kind && candidate.code === item.code,
    );
    if (!target) {
      throw new InvalidMinutesDataError(
        `El código «${item.code}» no pertenece al catálogo vigente.`,
      );
    }
    registerKey(usedKeys, item.kind, item.code);
    const title = target.title.trim().slice(0, MAX_TARGET_TITLE_LENGTH);
    contributions.push(
      MinutesContribution.create({
        id: idGenerator(),
        minutesId: minutes.id,
        kind: item.kind,
        code: item.code,
        heading: `${item.code} · ${title}`,
        text: item.text,
        order,
        createdBy: actorId,
        createdAt: now,
      }),
    );
  });

  for (const current of existing) {
    if (current.kind === 'OPEN_QUESTION' && !usedIds.has(current.id)) {
      throw new InvalidMinutesDataError(
        'Los aportes de preguntas abiertas provienen de las encuestas y no se pueden quitar.',
      );
    }
  }

  return { minutes: minutes.withAgenda(agenda, now), contributions };
}

function registerKey(used: Set<string>, kind: string, code: string | null): void {
  const key = targetKey(kind, code);
  if (used.has(key)) {
    throw new InvalidMinutesDataError(`Ya existe un aporte para ${code ?? kind}.`);
  }
  used.add(key);
}
