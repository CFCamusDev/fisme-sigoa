const numberFormatter = new Intl.NumberFormat('es-PE');

/** Formatea una cantidad de caracteres con singular o plural correcto en español. */
export function characterCount(count: number): string {
  return count === 1 ? '1 carácter' : `${numberFormatter.format(count)} caracteres`;
}

/** Construye el mensaje estándar de longitud mínima («{subject} debe tener al menos …»). */
export function minLengthMessage(subject: string, minLength: number): string {
  return `${subject} debe tener al menos ${characterCount(minLength)}`;
}

/** Construye la pista estándar de longitud mínima («Mínimo …»). */
export function minLengthHint(minLength: number): string {
  return `Mínimo ${characterCount(minLength)}`;
}
