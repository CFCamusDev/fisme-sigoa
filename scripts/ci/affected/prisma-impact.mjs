import path from 'node:path';
import { toPosixPath } from './graph.mjs';

const PRISMA_ADDITIVE_CREATE_TABLE_RE =
  /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_]*))\s*\(/i;
const PRISMA_CREATE_INDEX_RE =
  /^CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_]*)\s+ON\s+(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_]*)\b)/i;
const PRISMA_CREATE_ENUM_RE =
  /^CREATE\s+TYPE\s+(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_]*)\b)\s+AS\s+ENUM\s*\(/i;
const PRISMA_ALTER_ENUM_ADD_VALUE_RE =
  /^ALTER\s+TYPE\s+(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_]*)\b)\s+ADD\s+VALUE\b/i;
const PRISMA_ALTER_TABLE_RE =
  /^ALTER\s+TABLE\s+(?:ONLY\s+)?(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_]*)\b)\s+([\s\S]+)$/i;

const ADD_COLUMN_RE =
  /^ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(?!CONSTRAINT\b|PRIMARY\b|UNIQUE\b|FOREIGN\b|CHECK\b|EXCLUDE\b)(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_]*)\b)\s+([\s\S]+)$/i;
const ADD_FK_RE =
  /^ADD\s+CONSTRAINT\s+(?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_]*)\s+FOREIGN\s+KEY\b[\s\S]*?\bREFERENCES\s+(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_]*)\b)/i;
const ADD_UNIQUE_RE = /^ADD\s+CONSTRAINT\s+(?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_]*)\s+UNIQUE\b/i;
const ADD_CHECK_RE = /^ADD\s+CONSTRAINT\s+(?:"[^"]+"|[a-zA-Z_][a-zA-Z0-9_]*)\s+CHECK\s*\(/i;
const REFERENCES_RE = /\bREFERENCES\s+(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_]*)\b)/gi;

/**
 * Extrae el mapa de tablas SQL -> modelos Prisma y enums -> modelos desde `schema.prisma`.
 * @param {string} schemaContent
 */
export function parsePrismaSchema(schemaContent) {
  const models = new Set();
  const tableToModel = new Map();
  const modelToTable = new Map();
  const enumNames = new Set();
  const enumToModels = new Map();

  if (!schemaContent) {
    return { models, tableToModel, modelToTable, enumNames, enumToModels };
  }

  const enumRegex = /^\s*enum\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/gm;
  let enumMatch;
  while ((enumMatch = enumRegex.exec(schemaContent)) !== null) {
    enumNames.add(enumMatch[1]);
    if (!enumToModels.has(enumMatch[1])) {
      enumToModels.set(enumMatch[1], new Set());
    }
  }

  const lines = schemaContent.split(/\r?\n/);
  let currentModel = null;
  let braceDepth = 0;
  let currentModelFields = [];
  let currentTable = null;

  for (const rawLine of lines) {
    const line = rawLine.replace(/\/\/.*$/, '').trim();
    if (!line) continue;

    if (!currentModel) {
      const m = /^model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/.exec(line);
      if (m) {
        currentModel = m[1];
        currentModelFields = [];
        currentTable = currentModel;
        braceDepth = (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
        if (braceDepth <= 0) {
          models.add(currentModel);
          tableToModel.set(currentTable, currentModel);
          modelToTable.set(currentModel, currentTable);
          currentModel = null;
        }
      }
      continue;
    }

    braceDepth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
    const mapMatch = /^@@map\(\s*["']([^"']+)["']\s*\)/.exec(line);
    if (mapMatch) {
      currentTable = mapMatch[1];
    } else if (!line.startsWith('@@') && !line.startsWith('}')) {
      const fieldMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(line);
      if (fieldMatch) {
        currentModelFields.push(fieldMatch[2]);
      }
    }

    if (braceDepth <= 0) {
      models.add(currentModel);
      tableToModel.set(currentTable, currentModel);
      tableToModel.set(currentModel, currentModel);
      modelToTable.set(currentModel, currentTable);
      for (const fieldType of currentModelFields) {
        if (enumNames.has(fieldType)) {
          enumToModels.get(fieldType)?.add(currentModel);
        }
      }
      currentModel = null;
    }
  }

  return { models, tableToModel, modelToTable, enumNames, enumToModels };
}

/**
 * Divide un archivo SQL en sentencias quitando comentarios y respetando comillas.
 * Detecta bloques dollar-quoted (`$$`) como señal no aditiva.
 * @param {string} sql
 * @returns {{ statements: string[], hasDollarQuote: boolean }}
 */
export function splitSqlStatements(sql) {
  const statements = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;
  let hasDollarQuote = false;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1] ?? '';

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        current += ' ';
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
        current += ' ';
      }
      continue;
    }

    if (inSingle) {
      current += ch;
      if (ch === "'" && next === "'") {
        current += next;
        i += 1;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }

    if (inDouble) {
      current += ch;
      if (ch === '"' && next === '"') {
        current += next;
        i += 1;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }

    if (ch === '-' && next === '-') {
      inLineComment = true;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }

    if (ch === '$' && next === '$') {
      hasDollarQuote = true;
    }

    if (ch === "'") {
      inSingle = true;
      current += ch;
      continue;
    }

    if (ch === '"') {
      inDouble = true;
      current += ch;
      continue;
    }

    if (ch === ';') {
      const normalized = current.replace(/\s+/g, ' ').trim();
      if (normalized) statements.push(normalized);
      current = '';
      continue;
    }

    current += ch;
  }

  const tail = current.replace(/\s+/g, ' ').trim();
  if (tail) statements.push(tail);

  return { statements, hasDollarQuote };
}

function splitTopLevelComma(text) {
  const parts = [];
  let current = '';
  let depth = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1] ?? '';
    if (inSingle) {
      current += ch;
      if (ch === "'" && next === "'") {
        current += next;
        i += 1;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      current += ch;
      if (ch === '"' && next === '"') {
        current += next;
        i += 1;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === '(') depth += 1;
    else if (ch === ')' && depth > 0) depth -= 1;
    else if (ch === ',' && depth === 0) {
      const part = current.trim();
      if (part) parts.push(part);
      current = '';
      continue;
    }
    current += ch;
  }

  const tail = current.trim();
  if (tail) parts.push(tail);
  return parts;
}

function recordTable(tableName, schemaInfo, tablesSet, modelsSet) {
  if (!tableName) return;
  tablesSet.add(tableName);
  const model = schemaInfo?.tableToModel?.get(tableName);
  if (model) {
    modelsSet.add(model);
  }
}

/**
 * Analiza una migración SQL contra la lista blanca estricta de sentencias aditivas.
 * @param {string} sql
 * @param {ReturnType<typeof parsePrismaSchema>} schemaInfo
 * @param {{ exemptNewTableReferences?: boolean }} [options] con `exemptNewTableReferences` las tablas
 *   referenciadas por una tabla creada en la misma migración no cuentan como tocadas (HU-094, CA4).
 * @returns {{ additive: boolean, models: string[], tables: string[], createdTables: string[], reason?: string }}
 */
export function analyzeMigrationSql(sql, schemaInfo, options = {}) {
  const { statements, hasDollarQuote } = splitSqlStatements(sql);
  if (hasDollarQuote) {
    return {
      additive: false,
      models: [],
      tables: [],
      reason: 'Contiene bloque procedural ($$) fuera de la lista blanca aditiva',
    };
  }

  const tablesSet = new Set();
  const modelsSet = new Set();
  const createdTables = new Set();
  const exempt = options.exemptNewTableReferences === true;
  if (exempt) {
    for (const stmt of statements) {
      const created = PRISMA_ADDITIVE_CREATE_TABLE_RE.exec(stmt);
      if (created) createdTables.add(created[1] || created[2]);
    }
  }

  for (const stmt of statements) {
    let m = PRISMA_ADDITIVE_CREATE_TABLE_RE.exec(stmt);
    if (m) {
      const table = m[1] || m[2];
      createdTables.add(table);
      recordTable(table, schemaInfo, tablesSet, modelsSet);
      if (!exempt) {
        REFERENCES_RE.lastIndex = 0;
        let refMatch;
        while ((refMatch = REFERENCES_RE.exec(stmt)) !== null) {
          recordTable(refMatch[1] || refMatch[2], schemaInfo, tablesSet, modelsSet);
        }
      }
      continue;
    }

    m = PRISMA_CREATE_INDEX_RE.exec(stmt);
    if (m) {
      const table = m[1] || m[2];
      recordTable(table, schemaInfo, tablesSet, modelsSet);
      continue;
    }

    m = PRISMA_CREATE_ENUM_RE.exec(stmt);
    if (m) {
      const enumName = m[1] || m[2];
      for (const model of schemaInfo?.enumToModels?.get(enumName) ?? []) {
        modelsSet.add(model);
        const tbl = schemaInfo?.modelToTable?.get(model);
        if (tbl) tablesSet.add(tbl);
      }
      continue;
    }

    m = PRISMA_ALTER_ENUM_ADD_VALUE_RE.exec(stmt);
    if (m) {
      const enumName = m[1] || m[2];
      for (const model of schemaInfo?.enumToModels?.get(enumName) ?? []) {
        modelsSet.add(model);
        const tbl = schemaInfo?.modelToTable?.get(model);
        if (tbl) tablesSet.add(tbl);
      }
      continue;
    }

    m = PRISMA_ALTER_TABLE_RE.exec(stmt);
    if (m) {
      const table = m[1] || m[2];
      const actions = splitTopLevelComma(m[3]);
      if (actions.length === 0) {
        return {
          additive: false,
          models: [],
          tables: [],
          reason: `ALTER TABLE vacío: ${stmt.slice(0, 80)}`,
        };
      }

      recordTable(table, schemaInfo, tablesSet, modelsSet);

      for (const action of actions) {
        const addColMatch = ADD_COLUMN_RE.exec(action);
        if (addColMatch) {
          const rest = addColMatch[3];
          const hasNotNull = /\bNOT\s+NULL\b/i.test(rest);
          const hasDefault = /\bDEFAULT\b|\bGENERATED\b/i.test(rest);
          if (hasNotNull && !hasDefault) {
            return {
              additive: false,
              models: [],
              tables: [],
              reason: `ADD COLUMN NOT NULL sin DEFAULT: ${action.slice(0, 80)}`,
            };
          }
          REFERENCES_RE.lastIndex = 0;
          let refMatch;
          while ((refMatch = REFERENCES_RE.exec(rest)) !== null) {
            recordTable(refMatch[1] || refMatch[2], schemaInfo, tablesSet, modelsSet);
          }
          continue;
        }

        const addFkMatch = ADD_FK_RE.exec(action);
        if (addFkMatch) {
          if (!(exempt && createdTables.has(table))) {
            recordTable(addFkMatch[1] || addFkMatch[2], schemaInfo, tablesSet, modelsSet);
          }
          continue;
        }

        if (ADD_UNIQUE_RE.test(action)) {
          continue;
        }

        if (ADD_CHECK_RE.test(action) && createdTables.has(table)) {
          continue;
        }

        return {
          additive: false,
          models: [],
          tables: [],
          reason: `Acción no aditiva en ALTER TABLE: ${action.slice(0, 80)}`,
        };
      }
      continue;
    }

    return {
      additive: false,
      models: [],
      tables: [],
      reason: `Sentencia fuera de la lista blanca aditiva: ${stmt.slice(0, 80)}`,
    };
  }

  return {
    additive: true,
    models: Array.from(modelsSet).sort(),
    tables: Array.from(tablesSet).sort(),
    createdTables: Array.from(createdTables).sort(),
  };
}

const INVERSE_RELATION_RE =
  /^[A-Za-z_][A-Za-z0-9_]*\s+([A-Za-z_][A-Za-z0-9_]*)(?:\[\]|\?)(?:\s+@relation\("[^"]*"\))?$/;

function normalizeSchemaLine(rawLine) {
  return rawLine
    .replace(/\/\/.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitSchemaBlocks(schemaContent) {
  const models = new Map();
  const enums = new Map();
  const rest = [];
  let current = null;
  for (const rawLine of schemaContent.split(/\r?\n/)) {
    const line = normalizeSchemaLine(rawLine);
    if (!line) continue;
    if (!current) {
      const m = /^(model|enum) ([A-Za-z_][A-Za-z0-9_]*) \{$/.exec(line);
      if (m) {
        current = { kind: m[1], name: m[2], lines: [] };
      } else {
        rest.push(line);
      }
      continue;
    }
    if (line === '}') {
      (current.kind === 'model' ? models : enums).set(current.name, current.lines);
      current = null;
    } else {
      current.lines.push(line);
    }
  }
  return { models, enums, rest, closed: current === null };
}

function countLines(lines) {
  const counts = new Map();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return counts;
}

/**
 * Compara `schema.prisma` base y head por modelo (HU-094, CA4). Un modelo existente solo queda «sin
 * tocar» si únicamente ganó campos inversos de relación hacia modelos nuevos; cualquier otra línea
 * agregada, eliminada o modificada lo marca como tocado. Un cambio fuera de los bloques `model`
 * (generator, datasource, enums), un modelo eliminado o un bloque ilegible devuelve `ok: false`.
 * @param {string | null} baseContent
 * @param {string | null} headContent
 * @returns {{ ok: true, touchedModels: string[] } | { ok: false, reason: string }}
 */
export function analyzeSchemaDiff(baseContent, headContent) {
  if (typeof baseContent !== 'string' || typeof headContent !== 'string') {
    return { ok: false, reason: 'no se pudo leer el esquema base o el actual' };
  }
  const base = splitSchemaBlocks(baseContent);
  const head = splitSchemaBlocks(headContent);
  if (!base.closed || !head.closed) {
    return { ok: false, reason: 'bloque de modelo sin cerrar en schema.prisma' };
  }
  if (base.rest.join('\n') !== head.rest.join('\n')) {
    return {
      ok: false,
      reason: 'cambió algo fuera de los modelos y enums (generator o datasource)',
    };
  }
  for (const name of base.models.keys()) {
    if (!head.models.has(name)) return { ok: false, reason: `el modelo ${name} fue eliminado` };
  }
  for (const [name, baseLines] of base.enums) {
    const headLines = head.enums.get(name);
    if (!headLines || headLines.join(' | ') !== baseLines.join(' | ')) {
      return { ok: false, reason: `el enum ${name} fue modificado o eliminado` };
    }
  }
  const touched = [];
  for (const [name, headLines] of head.models) {
    const baseLines = base.models.get(name);
    if (!baseLines) continue;
    const baseCounts = countLines(baseLines);
    const headCounts = countLines(headLines);
    let modified = false;
    for (const [line, count] of baseCounts) {
      if ((headCounts.get(line) ?? 0) < count) modified = true;
    }
    for (const [line, count] of headCounts) {
      const extra = count - (baseCounts.get(line) ?? 0);
      if (extra <= 0) continue;
      const inverse = INVERSE_RELATION_RE.exec(line);
      const isNewModelInverse =
        inverse && head.models.has(inverse[1]) && !base.models.has(inverse[1]);
      if (!isNewModelInverse) modified = true;
    }
    if (modified) touched.push(name);
  }
  return { ok: true, touchedModels: touched.sort() };
}

function resolveModelFromPrismaType(typeIdent, knownModels) {
  if (!typeIdent) return null;
  if (knownModels.has(typeIdent)) return typeIdent;

  let bestMatch = null;
  for (const model of knownModels) {
    if (typeIdent.startsWith(model)) {
      const nextChar = typeIdent[model.length];
      if (!nextChar || /[A-Z0-9_]/.test(nextChar)) {
        if (!bestMatch || model.length > bestMatch.length) {
          bestMatch = model;
        }
      }
    }
  }
  return bestMatch;
}

/**
 * Encuentra archivos del grafo que referencian directamente los modelos o tablas tocados.
 * @param {string[]} touchedModels
 * @param {string[]} touchedTables
 * @param {ReturnType<typeof parsePrismaSchema>} schemaInfo
 * @param {{ nodes: Set<string>, prismaRefs?: Map<string, { delegates: string[], prismaTypes: string[], quotedIdentifiers: string[] }> }} graph
 * @returns {Array<{ file: string, matchedModel: string }>}
 */
export function findPrismaSeedFiles(touchedModels, touchedTables, schemaInfo, graph) {
  const modelSet = new Set(touchedModels);
  const tableSet = new Set(touchedTables);
  const delegateToModel = new Map();
  for (const model of touchedModels) {
    const delegate = model[0].toLowerCase() + model.slice(1);
    delegateToModel.set(delegate, model);
  }

  const seeds = [];
  if (!graph?.prismaRefs) return seeds;

  for (const node of graph.nodes) {
    const refs = graph.prismaRefs.get(node);
    if (!refs) continue;

    let matchedModel = null;
    for (const del of refs.delegates ?? []) {
      if (delegateToModel.has(del)) {
        matchedModel = delegateToModel.get(del);
        break;
      }
    }

    if (!matchedModel) {
      for (const pType of refs.prismaTypes ?? []) {
        const resolved = resolveModelFromPrismaType(pType, schemaInfo.models);
        if (resolved && modelSet.has(resolved)) {
          matchedModel = resolved;
          break;
        }
        if (!resolved && modelSet.has(pType)) {
          matchedModel = pType;
          break;
        }
      }
    }

    if (!matchedModel) {
      for (const qIdent of refs.quotedIdentifiers ?? []) {
        if (tableSet.has(qIdent)) {
          matchedModel = schemaInfo.tableToModel.get(qIdent) ?? qIdent;
          break;
        }
      }
    }

    if (matchedModel) {
      seeds.push({ file: node, matchedModel });
    }
  }

  return seeds.sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * Evalúa el impacto de los archivos Prisma cambiados (`schema.prisma` y `migration.sql`).
 * @param {{ prismaFiles: string[], schemaPath: string, contentReader?: { readHead: (f: string) => string | null } | null, graph: any }} params
 */
export function analyzePrismaImpact({
  prismaFiles,
  schemaPath,
  contentReader,
  graph,
  newTableTests = [],
}) {
  const normalizedSchema = toPosixPath(schemaPath || 'apps/backend/prisma/schema.prisma');
  const migrations = prismaFiles.filter((f) => path.posix.basename(f) === 'migration.sql');
  const schemaChanged = prismaFiles.includes(normalizedSchema);

  if (!contentReader) {
    return {
      mode: 'all',
      code: 'destructive-migration',
      file: prismaFiles[0],
      detail: 'Sin lector de contenido para analizar cambios de Prisma',
    };
  }

  if (schemaChanged && migrations.length === 0) {
    return {
      mode: 'all',
      code: 'destructive-migration',
      file: normalizedSchema,
      detail: 'schema.prisma modificado sin archivo migration.sql asociado',
    };
  }

  let schemaContent = null;
  try {
    schemaContent = contentReader.readHead(normalizedSchema);
  } catch (error) {
    return {
      mode: 'all',
      code: 'destructive-migration',
      file: normalizedSchema,
      detail: `No se pudo leer ${normalizedSchema}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  if (schemaContent === null) {
    return {
      mode: 'all',
      code: 'destructive-migration',
      file: normalizedSchema,
      detail: `No se encontró ${normalizedSchema} para resolver los modelos de Prisma`,
    };
  }

  const schemaInfo = parsePrismaSchema(schemaContent);
  let exemptNewTableReferences = false;
  let schemaDiff = null;
  const testsAvailable =
    newTableTests.length > 0 && newTableTests.every((testFile) => graph?.nodes?.has(testFile));
  if (testsAvailable && schemaChanged) {
    try {
      schemaDiff = analyzeSchemaDiff(contentReader.readBase(normalizedSchema), schemaContent);
    } catch {
      schemaDiff = null;
    }
    exemptNewTableReferences = schemaDiff?.ok === true;
  }
  const createdModels = new Set();
  const allTouchedModels = new Set();
  const allTouchedTables = new Set();

  for (const migFile of migrations) {
    let sql = null;
    try {
      sql = contentReader.readHead(migFile);
    } catch (error) {
      return {
        mode: 'all',
        code: 'destructive-migration',
        file: migFile,
        detail: `No se pudo leer ${migFile}: ${error instanceof Error ? error.message : String(error)}`,
      };
    }

    if (sql === null) {
      return {
        mode: 'all',
        code: 'destructive-migration',
        file: migFile,
        detail: `No se pudo leer la migración ${migFile}`,
      };
    }

    const analysis = analyzeMigrationSql(sql, schemaInfo, { exemptNewTableReferences });
    if (!analysis.additive) {
      return {
        mode: 'all',
        code: 'destructive-migration',
        file: migFile,
        detail: `Migración no aditiva en ${migFile}: ${analysis.reason}`,
      };
    }

    for (const model of analysis.models) allTouchedModels.add(model);
    for (const table of analysis.tables) allTouchedTables.add(table);
    for (const table of analysis.createdTables ?? []) {
      createdModels.add(schemaInfo.tableToModel.get(table) ?? table);
    }
  }

  if (exemptNewTableReferences) {
    for (const model of schemaDiff.touchedModels) {
      allTouchedModels.add(model);
      const table = schemaInfo.modelToTable.get(model);
      if (table) allTouchedTables.add(table);
    }
  }

  const touchedModels = Array.from(allTouchedModels).sort();
  const touchedTables = Array.from(allTouchedTables).sort();
  const seedFiles = findPrismaSeedFiles(touchedModels, touchedTables, schemaInfo, graph);
  if (exemptNewTableReferences && createdModels.size > 0) {
    const known = new Set(seedFiles.map((seed) => seed.file));
    const [firstModel] = Array.from(createdModels).sort();
    for (const testFile of newTableTests) {
      if (!known.has(testFile)) seedFiles.push({ file: testFile, matchedModel: firstModel });
    }
    seedFiles.sort((a, b) => a.file.localeCompare(b.file));
  }

  return {
    mode: 'affected',
    touchedModels,
    touchedTables,
    seedFiles,
    sourceFile: migrations[0] ?? normalizedSchema,
  };
}
