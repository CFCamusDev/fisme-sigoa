import path from 'node:path';

export const DEFAULT_PRISMA_SCHEMA_PATH = 'apps/backend/prisma/schema.prisma';

function normalizePosix(value) {
  if (!value) return '';
  const normalized = path.posix.normalize(String(value).replace(/\\/g, '/'));
  return normalized.replace(/^\.\//, '').replace(/\/$/, '');
}

/**
 * Extrae las rutas `output` declaradas en los bloques `generator` de `schema.prisma`.
 * @param {string} schemaContent
 * @returns {string[]}
 */
export function extractGeneratorOutputs(schemaContent) {
  if (!schemaContent || typeof schemaContent !== 'string') return [];

  const outputs = [];
  const lines = schemaContent.split(/\r?\n/);
  let inGenerator = false;
  let braceDepth = 0;

  for (const rawLine of lines) {
    const line = rawLine.replace(/\/\/.*$/, '').trim();
    if (!line) continue;

    if (!inGenerator) {
      const startMatch = /^generator\s+[A-Za-z_][A-Za-z0-9_]*\s*\{/.exec(line);
      if (startMatch) {
        inGenerator = true;
        braceDepth = (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
        const inlineOutput = /\boutput\s*=\s*(['"])([^'"]+)\1/.exec(line);
        if (inlineOutput?.[2]) {
          outputs.push(inlineOutput[2]);
        }
        if (braceDepth <= 0) {
          inGenerator = false;
        }
      }
      continue;
    }

    braceDepth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
    const outputMatch = /^output\s*=\s*(['"])([^'"]+)\1/.exec(line);
    if (outputMatch?.[2]) {
      outputs.push(outputMatch[2]);
    }

    if (braceDepth <= 0) {
      inGenerator = false;
    }
  }

  return outputs;
}

/**
 * Resuelve los directorios de cliente Prisma generado relativos a la raíz del repositorio.
 * Si el schema no se puede leer o no declara `output`, devuelve `[]`.
 * @param {(filePath: string) => string | undefined} readFile
 * @param {string} [schemaPath]
 * @returns {string[]}
 */
export function findGeneratedClientDirs(readFile, schemaPath = DEFAULT_PRISMA_SCHEMA_PATH) {
  if (typeof readFile !== 'function') return [];
  const normalizedSchema = normalizePosix(schemaPath);
  if (!normalizedSchema) return [];

  const content = readFile(normalizedSchema);
  if (!content) return [];

  const schemaDir = path.posix.dirname(normalizedSchema);
  const dirs = new Set();

  for (const rawOutput of extractGeneratorOutputs(content)) {
    const outputPosix = rawOutput.replace(/\\/g, '/').trim();
    if (!outputPosix) continue;
    const joined =
      schemaDir && schemaDir !== '.' ? path.posix.join(schemaDir, outputPosix) : outputPosix;
    const resolved = normalizePosix(joined);
    if (!resolved || resolved === '.' || resolved.startsWith('..')) continue;
    dirs.add(resolved);
  }

  return Array.from(dirs).sort();
}

/**
 * Indica si una ruta relativa POSIX pertenece a alguno de los directorios generados.
 * @param {string} relPath
 * @param {string[]} generatedDirs
 * @returns {boolean}
 */
export function isInsideGeneratedDir(relPath, generatedDirs) {
  if (!relPath || !Array.isArray(generatedDirs) || generatedDirs.length === 0) return false;
  const normalized = normalizePosix(relPath);
  for (const dir of generatedDirs) {
    if (!dir) continue;
    if (normalized === dir || normalized.startsWith(`${dir}/`)) {
      return true;
    }
  }
  return false;
}
