/**
 * Formatea el código de una acción de mejora anteponiendo su tipo para evitar
 * confusión con el correlativo de actas (`AM-EPIS-NN/AAAA`).
 */
export function formatActionCodeLabel(code: string): string {
  return `Acción de mejora ${code}`;
}

/**
 * Formatea el número de un acta anteponiendo su tipo para evitar
 * confusión con el correlativo de acciones de mejora (`AM-EPIS-NN/AAAA`).
 */
export function formatMinutesNumberLabel(number: string): string {
  return `Acta ${number}`;
}
