import { spawnSync } from 'node:child_process';
import path from 'node:path';

/**
 * Normaliza una ruta de archivo con separadores `/` (soporta rutas Windows y POSIX).
 * @param {string} rawPath
 * @returns {string}
 */
export function normalizeRepoPath(rawPath) {
  const trimmed = String(rawPath ?? '').trim();
  if (!trimmed) return '';
  const normalized = trimmed.includes('\\') ? path.win32.normalize(trimmed) : trimmed;
  return normalized.replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * Parsea la salida JSON de `gh api repos/{repo}/pulls/{n}/files --paginate --slurp`.
 * @param {string} rawJson
 * @returns {Array<{ filename: string, status: string }>}
 */
export function parsePrFilesJson(rawJson) {
  const text = String(rawJson ?? '').trim();
  if (!text) return [];
  const parsed = JSON.parse(text);
  const items = Array.isArray(parsed) && Array.isArray(parsed[0]) ? parsed.flat() : parsed;
  if (!Array.isArray(items)) {
    throw new Error('La respuesta de gh api files no es un arreglo JSON válido.');
  }
  return items
    .filter((entry) => entry && typeof entry.filename === 'string')
    .map((entry) => ({
      filename: normalizeRepoPath(entry.filename),
      status: String(entry.status ?? 'modified'),
    }))
    .filter((entry) => entry.filename.length > 0);
}

/**
 * Obtiene los archivos modificados de un PR usando `gh api`.
 * @param {{ repo: string, prNumber: string | number, execGh?: (args: string[]) => { status: number, stdout: string, stderr: string } }} options
 * @returns {Array<{ filename: string, status: string }>}
 */
export function fetchPrChangedFiles({ repo, prNumber, execGh }) {
  if (!repo || !prNumber) {
    throw new Error('Faltan repo o prNumber para consultar archivos del PR.');
  }
  const args = ['api', `repos/${repo}/pulls/${prNumber}/files`, '--paginate', '--slurp'];
  const runner =
    execGh ??
    ((ghArgs) =>
      spawnSync('gh', ghArgs, {
        encoding: 'utf8',
        env: process.env,
        shell: false,
      }));
  const res = runner(args);
  if (res.status !== 0) {
    throw new Error((res.stderr || 'Error al consultar archivos del PR con gh').trim());
  }
  return parsePrFilesJson(res.stdout);
}
