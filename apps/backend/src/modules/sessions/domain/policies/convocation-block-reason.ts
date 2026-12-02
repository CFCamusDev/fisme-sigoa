import {
  ConvocationSessionInPastError,
  ConvocationWithoutListError,
  ConvocationWithoutRecipientsError,
} from '../errors/index.js';
import { assertConvocable, type AssertConvocableInput } from './convocation-content.js';

export type ConvocationBlockReason =
  | 'NO_LIST'
  | 'NO_RECIPIENTS_WITH_EMAIL'
  | 'IN_THE_PAST'
  | 'ALREADY_CONVOKED'
  | 'NOT_CONVOKED'
  | 'UNCHANGED'
  | 'IN_PROGRESS';

/** Motivo por el que una sesión no es convocable (sin lanzar); `null` si lo es. */
export function getConvocableBlockReason(
  input: AssertConvocableInput,
): ConvocationBlockReason | null {
  try {
    assertConvocable(input);
    return null;
  } catch (error) {
    if (error instanceof ConvocationWithoutListError) {
      return 'NO_LIST';
    }
    if (error instanceof ConvocationWithoutRecipientsError) {
      return 'NO_RECIPIENTS_WITH_EMAIL';
    }
    if (error instanceof ConvocationSessionInPastError) {
      return 'IN_THE_PAST';
    }
    throw error;
  }
}
