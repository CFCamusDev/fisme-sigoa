export const DEFAULT_STDERR_LOG_LIMIT = 4096;

/**
 * Elimina credenciales, URLs con usuario/clave y rutas absolutas del `stderr` de `pg_dump`
 * antes de enviarlo al log técnico (RNF-022, RNF-037).
 */
export function sanitizeDumpStderr(
  rawStderr: string,
  maxLength = DEFAULT_STDERR_LOG_LIMIT,
): string {
  if (!rawStderr) {
    return '';
  }

  let sanitized = rawStderr
    // Credenciales en URLs: scheme://user:pass@host -> scheme://[REDACTED]@host
    .replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)[^@\s/]+@/g, '$1[REDACTED]@')
    // Pares clave=valor o clave: valor con secretos
    .replace(/\b(PGPASSWORD|password|passwd)(\s*[=:]\s*)(\S+)/gi, '$1$2[REDACTED]')
    // Rutas absolutas de Windows (ej. C:\backups\manual\dump.sql)
    .replace(/[A-Za-z]:\\[^\s"'(),;]+/g, '[PATH]')
    // Rutas absolutas Unix fuera de URLs (empiezan tras inicio, espacio o delimitador, no `//`)
    .replace(/(^|[\s"'(=:])\/(?!\/)(?:[^\s"'(),:;]+)/g, '$1[PATH]');

  if (sanitized.length > maxLength) {
    sanitized = sanitized.slice(0, maxLength);
  }
  return sanitized;
}
