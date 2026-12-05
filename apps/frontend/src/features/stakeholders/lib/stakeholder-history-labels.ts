import type { SessionModalityValue } from '@sigoa/shared';

export const HISTORY_SESSION_MODALITY_LABELS: Record<SessionModalityValue, string> = {
  VIRTUAL: 'Virtual',
  IN_PERSON: 'Presencial',
  HYBRID: 'Híbrida',
};

export const HISTORY_RESPONSE_CHANNEL_LABELS = {
  INVITATION: 'por invitación',
  SESSION_LINK: 'por el enlace de la sesión',
} as const;
