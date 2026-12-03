import type { MinutesSourceProcessType } from '../domain/ports/minutes-source-reader.js';

/** Etiquetas en español de los procesos para la agenda del acta (el módulo no importa las del frontend). */
export const MINUTES_PROCESS_TYPE_LABELS: Record<MinutesSourceProcessType, string> = {
  P611: '6.1.1 Establecer y validar OE',
  P612: '6.1.2 Medir OE (anual)',
  P613: '6.1.3 Revisar OE (cada 3 años)',
  P621: '6.2.1 Establecer AG',
  P622: '6.2.2 Medición directa de AG (semestral)',
  P623: '6.2.3 Medición indirecta de AG (anual)',
};

export function processAgendaLabel(type: MinutesSourceProcessType, name: string): string {
  return `${name} (${MINUTES_PROCESS_TYPE_LABELS[type]})`;
}
