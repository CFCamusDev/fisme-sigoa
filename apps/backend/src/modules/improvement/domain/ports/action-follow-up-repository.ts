import type { ActionFollowUp, ActionFollowUpProps } from '../entities/action-follow-up.js';

export interface ActionFollowUpRepository {
  /** Inserta el seguimiento con sus evidencias. Solo existe `create`: el historial es inmutable. */
  create(followUp: ActionFollowUp): Promise<void>;

  /** Historial de la acción, el más reciente primero. */
  listByAction(actionId: string): Promise<readonly ActionFollowUpProps[]>;
}
