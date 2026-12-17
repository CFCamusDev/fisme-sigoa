#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContentReader } from './content-reader.mjs';
import { buildGraph, toPosixPath } from './graph.mjs';
import { analyzePackageImpact } from './package-impact.mjs';
import { analyzePrismaImpact } from './prisma-impact.mjs';
import { findTextReferenceMatches } from './references.mjs';
import { analyzeAdditiveRoutesMount } from './routes-diff.mjs';
import { analyzeAdditiveShared } from './shared-additive.mjs';
import {
  classifyFile,
  classifyTestFile,
  getCompositionChainSeeds,
  getModuleAffinityMatches,
  isCompositionRoot,
  isInertFile,
  loadRules,
  matchesE2eFullTrigger,
} from './rules.mjs';
import { refineSharedEdges } from './symbols.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);

/**
 * Interpreta los argumentos del CLI de `select.mjs`.
 * @param {string[]} argv
 * @returns {{ base: string, explain: boolean, json: boolean }}
 */
export function parseArgs(argv) {
  const result = { base: 'develop', explain: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--base') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--base requiere una rama o commit.');
      result.base = value;
      i += 1;
    } else if (arg === '--explain') {
      result.explain = true;
    } else if (arg === '--json') {
      result.json = true;
    } else {
      throw new Error(`Argumento desconocido: ${arg}`);
    }
  }
  return result;
}

/**
 * Recolecta los archivos cambiados desde `base` (incluye no confirmados y sin seguimiento).
 * Con `mergeBase: true` compara contra `git merge-base <base> HEAD` (equivalente a `base...HEAD`).
 * Devuelve `null` si no se puede calcular el diff (por ejemplo, base inexistente).
 * @param {string | { base?: string, root?: string, mergeBase?: boolean, exec?: typeof execFileSync }} [baseOrOptions]
 * @param {string} [rootArg]
 * @returns {string[] | null}
 */
export function collectChangedFiles(baseOrOptions = 'develop', rootArg = repoRoot) {
  const opts =
    typeof baseOrOptions === 'object' && baseOrOptions !== null
      ? {
          base: baseOrOptions.base ?? 'develop',
          root: baseOrOptions.root ?? repoRoot,
          mergeBase: Boolean(baseOrOptions.mergeBase),
          exec: baseOrOptions.exec ?? execFileSync,
        }
      : {
          base: baseOrOptions,
          root: rootArg,
          mergeBase: false,
          exec: execFileSync,
        };

  try {
    let diffTarget = opts.base;
    if (opts.mergeBase) {
      diffTarget = opts
        .exec('git', ['merge-base', opts.base, 'HEAD'], {
          cwd: opts.root,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        })
        .trim();
      if (!diffTarget) return null;
    }

    const changed = opts
      .exec(
        'git',
        ['-c', 'core.quotepath=false', 'diff', '--name-only', '--diff-filter=d', diffTarget],
        {
          cwd: opts.root,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      )
      .split(/\r?\n/)
      .filter(Boolean);

    const untracked = opts
      .exec('git', ['ls-files', '--others', '--exclude-standard'], {
        cwd: opts.root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      .split(/\r?\n/)
      .filter(Boolean);

    return Array.from(
      new Set([...changed, ...untracked].map((f) => toPosixPath(f)).filter(Boolean)),
    );
  } catch {
    return null;
  }
}

function collectAllTests(graph, rules) {
  const all = {
    backendUnit: [],
    backendIntegration: [],
    frontend: [],
    shared: [],
  };
  for (const node of graph.nodes) {
    const cat = classifyTestFile(node, rules);
    if (cat && cat !== 'e2e') {
      all[cat].push(node);
    }
  }
  all.backendUnit.sort();
  all.backendIntegration.sort();
  all.frontend.sort();
  all.shared.sort();
  return all;
}

function buildTotals(selection, allTests) {
  return {
    backendUnit: { selected: selection.backendUnit.length, total: allTests.backendUnit.length },
    backendIntegration: {
      selected: selection.backendIntegration.length,
      total: allTests.backendIntegration.length,
    },
    frontend: { selected: selection.frontend.length, total: allTests.frontend.length },
    shared: { selected: selection.shared.length, total: allTests.shared.length },
  };
}

function isStaticCodeFile(filePath) {
  return CODE_EXTENSIONS.has(path.posix.extname(filePath).toLowerCase());
}

function reachesE2eByGraph(file, graph, rules) {
  if (!graph?.reverse) return false;
  const cat = classifyTestFile(file, rules);
  if (cat && cat !== 'e2e') return false;
  if (isInertFile(file, rules)) return false;

  const queue = [file];
  const visited = new Set([file]);
  while (queue.length > 0) {
    const node = queue.shift();
    const deps = graph.reverse.get(node);
    if (!deps) continue;
    for (const dep of deps) {
      if (dep.startsWith('apps/frontend/e2e/')) return true;
      if (!visited.has(dep)) {
        visited.add(dep);
        queue.push(dep);
      }
    }
  }
  return false;
}

/**
 * Carga el mapa spec–feature E2E (`apps/frontend/e2e/spec-map.json`) si existe.
 * @param {string} [root]
 */
export function loadSpecMap(root = repoRoot) {
  const mapPath = path.join(root, 'apps', 'frontend', 'e2e', 'spec-map.json');
  if (!fs.existsSync(mapPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  } catch {
    return null;
  }
}

function resolveTriggerWithSpecMap(file, specMap, rules) {
  const normalized = toPosixPath(file);

  if (normalized === 'apps/frontend/e2e/spec-map.json') {
    return { matched: false, reason: 'Cambio en el mapa spec–feature E2E' };
  }
  if (normalized === 'scripts/ci/affected/rules.json') {
    return { matched: false, reason: 'Cambio en reglas de selección afectada' };
  }
  if (normalized.startsWith('apps/frontend/e2e/support/')) {
    return { matched: false, reason: `Cambio en soporte E2E: ${normalized}` };
  }
  if (normalized.startsWith('packages/shared/')) {
    return { matched: false, reason: `Cambio en paquete compartido: ${normalized}` };
  }
  if ((rules.compositionRoots ?? []).includes(normalized)) {
    return { matched: false, reason: `Cambio en raíz de composición: ${normalized}` };
  }
  if (
    normalized.startsWith('apps/frontend/src/components/') ||
    normalized.startsWith('apps/frontend/src/lib/') ||
    normalized.startsWith('apps/frontend/src/stores/') ||
    normalized.startsWith('apps/frontend/src/hooks/')
  ) {
    return { matched: false, reason: `Cambio transversal en frontend: ${normalized}` };
  }
  if (
    normalized.startsWith('apps/frontend/src/routes/__root') ||
    normalized === 'apps/frontend/src/routes/_app.tsx' ||
    normalized === 'apps/frontend/src/routes/_auth.tsx'
  ) {
    return { matched: false, reason: `Cambio en layout o ruta raíz: ${normalized}` };
  }
  if (
    normalized.startsWith('apps/frontend/src/features/auth/') ||
    normalized.startsWith('apps/backend/src/modules/auth/') ||
    normalized.startsWith('apps/frontend/src/routes/_auth/')
  ) {
    return { matched: false, reason: `Cambio en autenticación: ${normalized}` };
  }

  const entries = Object.entries(specMap.specs ?? {});

  const specMatch = normalized.match(/^apps\/frontend\/e2e\/([^/]+\.spec\.ts)$/);
  if (specMatch) {
    const specName = specMatch[1];
    const entry = specMap.specs?.[specName];
    if (entry && entry.transversal === false) {
      return {
        matched: true,
        specs: [specName],
        via: `spec:${specName}`,
        file: normalized,
      };
    }
    return { matched: false, reason: `Cambio en spec transversal o sin mapa: ${normalized}` };
  }

  const featureMatch = normalized.match(/^apps\/frontend\/src\/features\/([^/]+)\//);
  if (featureMatch) {
    const feature = featureMatch[1];
    const specs = entries
      .filter(([, entry]) => entry.transversal === false && entry.features?.includes(feature))
      .map(([name]) => name);
    if (specs.length > 0) {
      return { matched: true, specs, via: `feature:${feature}`, file: normalized };
    }
    return { matched: false, reason: `Feature sin specs E2E dedicados: ${feature}` };
  }

  const routeMatch = normalized.match(/^apps\/frontend\/src\/routes\/(.+)\.tsx$/);
  if (routeMatch && !normalized.endsWith('.test.tsx')) {
    const routeId = routeMatch[1];
    const specs = entries
      .filter(([, entry]) => entry.transversal === false && entry.routes?.includes(routeId))
      .map(([name]) => name);
    if (specs.length > 0) {
      return { matched: true, specs, via: `route:${routeId}`, file: normalized };
    }
    return { matched: false, reason: `Ruta sin specs E2E dedicados: ${routeId}` };
  }

  const moduleMatch = normalized.match(/^apps\/backend\/src\/modules\/([^/]+)\//);
  if (moduleMatch) {
    const mod = moduleMatch[1];
    const specs = entries
      .filter(([, entry]) => entry.transversal === false && entry.modules?.includes(mod))
      .map(([name]) => name);
    if (specs.length > 0) {
      return { matched: true, specs, via: `module:${mod}`, file: normalized };
    }
    return { matched: false, reason: `Módulo sin specs E2E dedicados: ${mod}` };
  }

  return { matched: false, reason: `Archivo sin asociación en spec-map.json: ${normalized}` };
}

/**
 * Decide el alcance de E2E (`full`, `files` o `none`) según las reglas de disparadores y el mapa spec–feature.
 * @param {string[]} changedFiles
 * @param {ReturnType<typeof loadRules>} rules
 * @param {ReturnType<typeof buildGraph> | null} [graph]
 * @param {{ specs?: Record<string, { features?: string[], routes?: string[], modules?: string[], transversal?: boolean }> } | null} [specMap]
 * @returns {{ scope: 'full' | 'files' | 'none', files?: string[], reason: string, explain?: Array<{ target: string, reason: string, via: string }> }}
 */
export function decideE2eScope(changedFiles, rules = loadRules(), graph = null, specMap = null) {
  if (!changedFiles || changedFiles.length === 0) {
    return { scope: 'none', reason: 'No hay archivos cambiados' };
  }

  const normalizedFiles = changedFiles.map((file) => toPosixPath(file));
  if (normalizedFiles.every((file) => isInertFile(file, rules))) {
    return { scope: 'none', reason: 'Solo cambiaron archivos de documentación o inertes' };
  }

  const triggers = normalizedFiles.filter(
    (file) =>
      matchesE2eFullTrigger(file, rules) || (graph && reachesE2eByGraph(file, graph, rules)),
  );
  if (triggers.length === 0) {
    return { scope: 'none', reason: 'Sin cambios que afecten E2E' };
  }

  if (!specMap || !specMap.specs) {
    return { scope: 'full', reason: `Cambios que afectan E2E: ${triggers.join(', ')}` };
  }

  const selectedSpecs = new Set();
  const explain = [];

  for (const trigger of triggers) {
    const res = resolveTriggerWithSpecMap(trigger, specMap, rules);
    if (!res.matched) {
      return { scope: 'full', reason: res.reason };
    }
    for (const spec of res.specs) {
      selectedSpecs.add(spec);
      explain.push({
        target: `apps/frontend/e2e/${spec}`,
        reason: `Asociado por ${res.via} desde ${res.file}`,
        via: res.file,
      });
    }
  }

  for (const [specName, entry] of Object.entries(specMap.specs)) {
    if (entry.transversal === true) {
      selectedSpecs.add(specName);
      explain.push({
        target: `apps/frontend/e2e/${specName}`,
        reason: 'Spec transversal incluido siempre en selección parcial E2E',
        via: 'transversal',
      });
    }
  }

  const files = Array.from(selectedSpecs)
    .sort()
    .map((specName) => `apps/frontend/e2e/${specName}`);
  const totalSpecs = Object.keys(specMap.specs).length;
  return {
    scope: 'files',
    files,
    reason: `${files.length} de ${totalSpecs} specs (asociación spec–feature)`,
    explain,
  };
}

/**
 * Analiza `routes.ts` cuando cambió: devuelve el montaje aditivo reconocido o el motivo por el que no
 * se reconoce (HU-094, CA3). Regla segura: sin lector de contenidos, sin las pruebas obligatorias en el
 * grafo o ante cualquier duda, devuelve `additive: false` y se mantiene la regla de raíz de composición.
 * @returns {null | { additive: true, moduleDir: string, route: string } | { additive: false, reason: string, line?: string }}
 */
function resolveAdditiveRoutes({ rules, graph, contentReader, changedFiles }) {
  const config = rules.additiveRoutes;
  if (!config || !changedFiles.includes(config.file)) return null;
  if (!contentReader) {
    return { additive: false, reason: 'no hay lector de contenidos para comparar routes.ts' };
  }
  const prefix = config.modulesPrefix;
  const result = analyzeAdditiveRoutesMount({
    baseText: contentReader.readBase(config.file),
    headText: contentReader.readHead(config.file),
    moduleExists: (moduleDir) =>
      Array.from(graph.nodes).some((node) => node.startsWith(`${prefix}${moduleDir}/`)),
  });
  if (!result.additive) return result;
  const mandatory = [...(config.smokeTests ?? []), ...(config.referenceTests ?? [])];
  const missing = mandatory.filter((testFile) => !graph.nodes.has(testFile));
  if (mandatory.length === 0 || missing.length > 0) {
    return {
      additive: false,
      reason: `faltan pruebas obligatorias del montaje aditivo en el grafo (${missing.join(', ') || 'ninguna configurada'})`,
    };
  }
  return result;
}

/**
 * Alcance E2E de un montaje aditivo: los specs que el mapa asocia al módulo (más los transversales).
 * Sin ninguno, informa «Sin E2E afectado» con el motivo.
 */
function mergeAdditiveMountE2e(e2eScope, moduleDir, specMap) {
  if (e2eScope.scope === 'full') return e2eScope;
  if (!specMap || !specMap.specs) {
    return {
      scope: 'full',
      reason: `Montaje aditivo del módulo ${moduleDir} sin mapa spec–feature para decidir el E2E`,
    };
  }
  const entries = Object.entries(specMap.specs);
  const moduleSpecs = entries
    .filter(([, entry]) => entry.transversal === false && entry.modules?.includes(moduleDir))
    .map(([name]) => name);
  if (moduleSpecs.length === 0 && e2eScope.scope === 'none') {
    return {
      scope: 'none',
      reason: `Sin E2E afectado: montaje aditivo del módulo ${moduleDir} en routes.ts y el mapa spec–feature no lo asocia a ningún spec`,
    };
  }
  const specs = new Set(moduleSpecs);
  const explain = [...(e2eScope.explain ?? [])];
  for (const file of e2eScope.files ?? []) specs.add(path.posix.basename(file));
  for (const name of moduleSpecs) {
    explain.push({
      target: `apps/frontend/e2e/${name}`,
      reason: `Asociado por módulo ${moduleDir} (montaje aditivo en routes.ts)`,
      via: 'apps/backend/src/routes.ts',
    });
  }
  for (const [name, entry] of entries) {
    if (entry.transversal === true) specs.add(name);
  }
  const files = Array.from(specs)
    .sort()
    .map((name) => `apps/frontend/e2e/${name}`);
  return {
    scope: 'files',
    files,
    reason: `${files.length} de ${entries.length} specs (asociación spec–feature)`,
    explain,
  };
}

function buildDefaultScopes() {
  return {
    tests: false,
    staticFull: false,
    deploy: false,
    frontend: false,
    workflows: false,
    prismaTypes: false,
  };
}

function buildAllScopes() {
  return {
    tests: true,
    staticFull: true,
    deploy: true,
    frontend: true,
    workflows: true,
    prismaTypes: true,
  };
}

/**
 * Calcula la selección de pruebas afectadas a partir de `changedFiles`, el grafo y las reglas.
 * @param {{
 *   changedFiles: string[] | null,
 *   graph: ReturnType<typeof buildGraph>,
 *   rules?: ReturnType<typeof loadRules>,
 *   contentReader?: { readBase: (f: string) => string | null, readHead: (f: string) => string | null } | null,
 * }} params
 */
export function selectAffected({
  changedFiles,
  graph,
  rules = loadRules(),
  contentReader = null,
  specMap = loadSpecMap(),
}) {
  const allTests = collectAllTests(graph, rules);

  if (changedFiles === null || changedFiles === undefined) {
    const detail = 'No se pudo calcular el diff respecto a la base';
    const selection = {
      ...allTests,
      e2e: { scope: 'full', reason: `Modo completo: ${detail.toLowerCase()}` },
      staticFiles: [],
    };
    return {
      mode: 'all',
      reason: detail,
      allReason: { code: 'no-diff', file: null, detail },
      scopes: buildAllScopes(),
      selection,
      totals: buildTotals(selection, allTests),
      explain: [
        {
          target: '*',
          reason: detail,
          via: null,
        },
      ],
    };
  }

  const normalizedChanged = Array.from(
    new Set(changedFiles.map((f) => toPosixPath(f)).filter(Boolean)),
  ).sort();

  if (normalizedChanged.length === 0) {
    const selection = {
      backendUnit: [],
      backendIntegration: [],
      frontend: [],
      shared: [],
      e2e: { scope: 'none', reason: 'No hay archivos cambiados' },
      staticFiles: [],
    };
    return {
      mode: 'affected',
      reason: 'No hay archivos cambiados',
      allReason: null,
      scopes: buildDefaultScopes(),
      selection,
      totals: buildTotals(selection, allTests),
      explain: [],
    };
  }

  const classifiedChanged = normalizedChanged.map((file) => ({
    file,
    classification: classifyFile(file, rules),
  }));
  const packageFiles = classifiedChanged
    .filter(({ classification }) => classification.kind === 'package')
    .map(({ file }) => file);
  const lockfilePath = rules.packageRules?.lockfile ?? 'pnpm-lock.yaml';
  const hasLockfile = normalizedChanged.includes(lockfilePath);

  for (const { file, classification } of classifiedChanged) {
    if (classification.kind === 'global' && !(file === lockfilePath && packageFiles.length > 0)) {
      const detail = classification.reason
        ? `Disparador global modificado (${file}): ${classification.reason}`
        : `Disparador global modificado: ${file}`;
      const selection = {
        ...allTests,
        e2e: { scope: 'full', reason: detail },
        staticFiles: normalizedChanged.filter(isStaticCodeFile),
      };
      return {
        mode: 'all',
        reason: detail,
        allReason: { code: 'global-trigger', file, detail },
        scopes: buildAllScopes(),
        selection,
        totals: buildTotals(selection, allTests),
        explain: [{ target: '*', reason: detail, via: file }],
      };
    }

    if (classification.kind === 'unknown' && !graph.nodes.has(file)) {
      const detail = `Archivo desconocido fuera de las reglas: ${file}`;
      const selection = {
        ...allTests,
        e2e: { scope: 'full', reason: detail },
        staticFiles: normalizedChanged.filter(isStaticCodeFile),
      };
      return {
        mode: 'all',
        reason: detail,
        allReason: { code: 'unknown-file', file, detail },
        scopes: buildAllScopes(),
        selection,
        totals: buildTotals(selection, allTests),
        explain: [{ target: '*', reason: detail, via: file }],
      };
    }
  }

  let packageImpact = null;
  if (packageFiles.length > 0) {
    packageImpact = analyzePackageImpact({
      packageFiles,
      hasLockfile,
      contentReader,
      rules,
    });
    if (packageImpact.mode === 'all') {
      const selection = {
        ...allTests,
        e2e: { scope: 'full', reason: packageImpact.detail },
        staticFiles: normalizedChanged.filter(isStaticCodeFile),
      };
      return {
        mode: 'all',
        reason: packageImpact.detail,
        allReason: {
          code: packageImpact.code,
          file: packageImpact.file,
          detail: packageImpact.detail,
        },
        scopes: buildAllScopes(),
        selection,
        totals: buildTotals(selection, allTests),
        explain: [{ target: '*', reason: packageImpact.detail, via: packageImpact.file }],
      };
    }
  }

  const prismaFiles = classifiedChanged
    .filter(({ classification }) => classification.kind === 'prisma')
    .map(({ file }) => file);
  let prismaImpact = null;
  if (prismaFiles.length > 0) {
    prismaImpact = analyzePrismaImpact({
      prismaFiles,
      schemaPath: rules.prisma?.schema ?? 'apps/backend/prisma/schema.prisma',
      contentReader,
      graph,
      newTableTests: rules.prisma?.newTableTests ?? [],
    });
    if (prismaImpact.mode === 'all') {
      const selection = {
        ...allTests,
        e2e: { scope: 'full', reason: prismaImpact.detail },
        staticFiles: normalizedChanged.filter(isStaticCodeFile),
      };
      return {
        mode: 'all',
        reason: prismaImpact.detail,
        allReason: {
          code: prismaImpact.code,
          file: prismaImpact.file,
          detail: prismaImpact.detail,
        },
        scopes: buildAllScopes(),
        selection,
        totals: buildTotals(selection, allTests),
        explain: [{ target: '*', reason: prismaImpact.detail, via: prismaImpact.file }],
      };
    }
  }

  const selectedSets = {
    backendUnit: new Set(),
    backendIntegration: new Set(),
    frontend: new Set(),
    shared: new Set(),
  };
  const explainMap = new Map();
  const staticFiles = new Set();
  const scopes = buildDefaultScopes();
  const expandedStartupApps = new Set();
  const extraE2eTriggers = new Set();

  function addSelectedTest(testFile, category, reason, via, direct = false, kind = undefined) {
    if (!selectedSets[category]) return;
    selectedSets[category].add(testFile);
    const existing = explainMap.get(testFile);
    if (!existing) {
      explainMap.set(testFile, {
        target: testFile,
        category,
        reason,
        via,
        direct,
        ...(kind ? { kind } : {}),
      });
    } else if (direct && !existing.direct) {
      existing.direct = true;
    }
  }

  function addStartupAppTests(appScope, sourceFile, reachedStartupFile) {
    if (!appScope || expandedStartupApps.has(appScope)) return;
    expandedStartupApps.add(appScope);
    const reason = reachedStartupFile
      ? `alcanza archivo de arranque ${reachedStartupFile} (cambio en ${sourceFile})`
      : `archivo de arranque de ${appScope} (${sourceFile})`;
    if (appScope === 'frontend') {
      for (const testFile of allTests.frontend) {
        addSelectedTest(testFile, 'frontend', reason, sourceFile, false, 'startup');
      }
    } else if (appScope === 'backend') {
      for (const testFile of allTests.backendUnit) {
        addSelectedTest(testFile, 'backendUnit', reason, sourceFile, false, 'startup');
      }
      for (const testFile of allTests.backendIntegration) {
        addSelectedTest(testFile, 'backendIntegration', reason, sourceFile, false, 'startup');
      }
    }
  }

  function addTextReferenceMatches(file) {
    for (const refMatch of findTextReferenceMatches(file, graph, rules)) {
      addSelectedTest(
        refMatch.testFile,
        refMatch.category,
        `referencia por texto (${refMatch.matchedLiteral}) al archivo ${file}`,
        file,
        true,
        'text-reference',
      );
    }
  }

  function traverseReverseFrom(seedNode, sourceFile, kind) {
    const queue = [{ node: seedNode, depth: 0 }];
    const visited = new Set([seedNode]);

    while (queue.length > 0) {
      const { node, depth } = queue.shift();
      const dependents = graph.reverse.get(node);
      if (!dependents) continue;

      for (const dep of dependents) {
        const depClass = classifyFile(dep, rules);
        if (depClass.kind === 'startup') {
          addStartupAppTests(depClass.scope, sourceFile, dep);
        }
        if ((kind === 'model' || kind === 'dependency') && matchesE2eFullTrigger(dep, rules)) {
          extraE2eTriggers.add(dep);
        }

        const depCat = classifyTestFile(dep, rules);
        if (depCat && depCat !== 'e2e') {
          const reason =
            kind === 'composition'
              ? `cadena de composición (${sourceFile} → ${seedNode}): importa ${node}`
              : `importa ${node} (cambio en ${sourceFile})`;
          addSelectedTest(
            dep,
            depCat,
            reason,
            sourceFile,
            kind !== 'composition' && depth === 0,
            kind,
          );
        }

        if (!visited.has(dep)) {
          visited.add(dep);
          // Si `dep` es una raíz de composición como nodo intermedio, corta la propagación (D3),
          // salvo en cambios de dependencia (`package.json`), donde un paquete roto impacta a
          // todos sus importadores transitivos incluido el arranque desde routes/app/server.
          if (kind === 'dependency' || !isCompositionRoot(dep, rules)) {
            queue.push({ node: dep, depth: depth + 1 });
          }
        }
      }
    }
  }

  const routesMount = resolveAdditiveRoutes({
    rules,
    graph,
    contentReader,
    changedFiles: normalizedChanged,
  });
  if (routesMount && !routesMount.additive) {
    const detail = routesMount.line ? ` (${routesMount.line})` : '';
    explainMap.set(`${rules.additiveRoutes.file}#additive`, {
      target: rules.additiveRoutes.file,
      reason: `montaje aditivo no aplicable: ${routesMount.reason}${detail}; se mantiene la regla de raíz de composición`,
      via: rules.additiveRoutes.file,
    });
  }

  for (const { file, classification } of classifiedChanged) {
    if (classification.kind === 'inert') {
      continue;
    }

    if (isStaticCodeFile(file)) {
      staticFiles.add(file);
    }

    if (routesMount?.additive && file === rules.additiveRoutes.file) {
      const moduleDirPrefix = `${rules.additiveRoutes.modulesPrefix}${routesMount.moduleDir}/`;
      const mountReason = `montaje aditivo del módulo ${routesMount.moduleDir} en ${file}`;
      for (const node of graph.nodes) {
        const category = classifyTestFile(node, rules);
        if (category && category !== 'e2e' && node.startsWith(moduleDirPrefix)) {
          addSelectedTest(node, category, mountReason, file, true, 'additive-mount');
        }
      }
      for (const testFile of [
        ...(rules.additiveRoutes.smokeTests ?? []),
        ...(rules.additiveRoutes.referenceTests ?? []),
      ]) {
        const category = classifyTestFile(testFile, rules);
        if (category && category !== 'e2e') {
          addSelectedTest(
            testFile,
            category,
            `${mountReason} (prueba de humo o de referencia)`,
            file,
            true,
            'additive-mount',
          );
        }
      }
      addTextReferenceMatches(file);
      continue;
    }

    if (classification.kind === 'static') {
      scopes.staticFull = true;
      addTextReferenceMatches(file);
      continue;
    }

    if (classification.kind === 'deploy') {
      scopes.deploy = true;
      addTextReferenceMatches(file);
      continue;
    }

    if (classification.kind === 'frontend') {
      scopes.frontend = true;
      addTextReferenceMatches(file);
      continue;
    }

    if (classification.kind === 'workflows') {
      scopes.workflows = true;
      scopes.staticFull = true;
      addTextReferenceMatches(file);
      continue;
    }

    if (classification.kind === 'referenceData') {
      addTextReferenceMatches(file);
      continue;
    }

    if (classification.kind === 'prisma' || file === lockfilePath) {
      continue;
    }

    if (classification.kind === 'package') {
      addTextReferenceMatches(file);
      continue;
    }

    if (classification.kind === 'startup') {
      addStartupAppTests(classification.scope, file, null);
      continue;
    }

    if (classification.kind === 'test' && classification.scope !== 'e2e') {
      addSelectedTest(file, classification.scope, 'prueba modificada directamente', file, true);
      continue;
    }
    if (classification.kind === 'test' && classification.scope === 'e2e') {
      continue;
    }

    traverseReverseFrom(file, file, undefined);

    for (const chainSeed of getCompositionChainSeeds(file, rules)) {
      traverseReverseFrom(chainSeed, file, 'composition');
    }

    for (const affinityTest of getModuleAffinityMatches(file, graph.nodes, rules)) {
      const cat = classifyTestFile(affinityTest, rules);
      if (cat && cat !== 'e2e') {
        addSelectedTest(affinityTest, cat, `afinidad de módulo con ${file}`, file);
      }
    }
  }

  if (prismaImpact && prismaImpact.mode === 'affected') {
    scopes.prismaTypes = true;
    for (const { file: seedFile, matchedModel } of prismaImpact.seedFiles) {
      if (matchesE2eFullTrigger(seedFile, rules)) {
        extraE2eTriggers.add(seedFile);
      }
      const cat = classifyTestFile(seedFile, rules);
      if (cat && cat !== 'e2e') {
        addSelectedTest(
          seedFile,
          cat,
          `modelo Prisma ${matchedModel} en ${prismaImpact.sourceFile}`,
          prismaImpact.sourceFile,
          true,
          'model',
        );
      }
      traverseReverseFrom(seedFile, prismaImpact.sourceFile, 'model');
    }
  }

  if (packageImpact && packageImpact.mode === 'affected') {
    if (packageImpact.staticFull) {
      scopes.staticFull = true;
    }
    for (const { file: manifestFile, pkgName } of packageImpact.changedDependencies) {
      for (const importer of graph.externalReverse?.get(pkgName) ?? []) {
        if (matchesE2eFullTrigger(importer, rules)) {
          extraE2eTriggers.add(importer);
        }
        const cat = classifyTestFile(importer, rules);
        if (cat && cat !== 'e2e') {
          addSelectedTest(
            importer,
            cat,
            `dependencia ${pkgName} modificada en ${manifestFile}`,
            manifestFile,
            true,
            'dependency',
          );
        }
        traverseReverseFrom(importer, manifestFile, 'dependency');
      }
    }
  }

  const mountFile = routesMount?.additive ? rules.additiveRoutes.file : null;
  const sharedAdditive = analyzeAdditiveShared({
    changedFiles: normalizedChanged,
    contentReader,
    graph,
  });
  if (sharedAdditive && !sharedAdditive.additive) {
    explainMap.set('packages/shared#additive', {
      target: sharedAdditive.file ?? 'packages/shared',
      reason: `cambio aditivo de packages/shared no aplicable: ${sharedAdditive.reason}; se mantiene la regla de paquete compartido`,
      via: sharedAdditive.file ?? 'packages/shared',
    });
  }
  const e2eExcluded = new Set(sharedAdditive?.additive ? sharedAdditive.files : []);
  if (mountFile) e2eExcluded.add(mountFile);
  const e2eChanged = normalizedChanged.filter((file) => !e2eExcluded.has(file));
  if (sharedAdditive?.additive) {
    for (const importer of sharedAdditive.importers) {
      if (classifyTestFile(importer, rules) === null && !e2eChanged.includes(importer)) {
        e2eChanged.push(importer);
      }
    }
  }
  let e2eScope = decideE2eScope(e2eChanged, rules, graph, specMap);
  if (routesMount?.additive) {
    e2eScope = mergeAdditiveMountE2e(e2eScope, routesMount.moduleDir, specMap);
  }
  if (e2eScope.scope !== 'full' && extraE2eTriggers.size > 0) {
    e2eScope = {
      scope: 'full',
      reason: `Cambios que afectan E2E: ${Array.from(extraE2eTriggers).sort().join(', ')}`,
    };
  }
  if (e2eScope.scope === 'files' && Array.isArray(e2eScope.explain)) {
    for (const entry of e2eScope.explain) {
      if (!explainMap.has(entry.target)) {
        explainMap.set(entry.target, {
          target: entry.target,
          reason: entry.reason,
          via: entry.via,
          direct: true,
        });
      }
    }
  }

  // Pruebas orquestadoras (ej. worker-isolation) que ejecutan en subproceso otras pruebas referenciadas por ruta.
  const currentlySelectedTests = [
    ...selectedSets.backendUnit,
    ...selectedSets.backendIntegration,
    ...selectedSets.frontend,
    ...selectedSets.shared,
  ];
  if (currentlySelectedTests.length > 0 && graph?.literals) {
    const TEST_LITERAL_RE = /\.(test|spec)\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
    const orchestratorNodes = [];
    for (const node of graph.nodes) {
      const cat = classifyTestFile(node, rules);
      if (!cat || cat === 'e2e' || node.includes('/architecture/')) continue;
      const lits = graph.literals.get(node) ?? [];
      if (lits.some((lit) => lit.includes('/') && TEST_LITERAL_RE.test(lit))) {
        orchestratorNodes.push(node);
      }
    }
    if (orchestratorNodes.length > 0) {
      const orchestratorSubgraph = {
        nodes: new Set(orchestratorNodes),
        literals: graph.literals,
      };
      for (const selectedTest of currentlySelectedTests) {
        for (const refMatch of findTextReferenceMatches(selectedTest, orchestratorSubgraph, rules, {
          exactFileOnly: true,
        })) {
          addSelectedTest(
            refMatch.testFile,
            refMatch.category,
            `referencia por ruta (${refMatch.matchedLiteral}) a prueba afectada ${selectedTest}`,
            selectedTest,
            false,
            'composition',
          );
        }
      }
    }
  }

  const selection = {
    backendUnit: Array.from(selectedSets.backendUnit).sort(),
    backendIntegration: Array.from(selectedSets.backendIntegration).sort(),
    frontend: Array.from(selectedSets.frontend).sort(),
    shared: Array.from(selectedSets.shared).sort(),
    e2e: e2eScope,
    staticFiles: Array.from(staticFiles).sort(),
  };

  scopes.tests =
    selection.backendUnit.length > 0 ||
    selection.backendIntegration.length > 0 ||
    selection.frontend.length > 0 ||
    selection.shared.length > 0 ||
    e2eScope.scope === 'full' ||
    e2eScope.scope === 'files';

  return {
    mode: 'affected',
    reason: `Selección calculada para ${normalizedChanged.length} archivo(s) cambiado(s)`,
    allReason: null,
    scopes,
    selection,
    totals: buildTotals(selection, allTests),
    explain: Array.from(explainMap.values()).sort((a, b) => a.target.localeCompare(b.target)),
  };
}

/**
 * Construye el grafo del repositorio, refina `@sigoa/shared` y calcula la selección.
 * @param {{ base?: string, root?: string, mergeBase?: boolean, changedFiles?: string[] | null }} [options]
 */
export function runSelection(options = {}) {
  const root = options.root ?? repoRoot;
  const rules = loadRules();
  const graph = buildGraph({ root, schemaPath: rules.prisma?.schema });
  refineSharedEdges(graph);
  const base = options.base ?? 'develop';
  const changedFiles =
    options.changedFiles !== undefined
      ? options.changedFiles
      : collectChangedFiles({
          base,
          root,
          mergeBase: Boolean(options.mergeBase),
        });

  let effectiveBase = base;
  if (options.mergeBase && !options.contentReader) {
    try {
      const mergeBaseSha = execFileSync('git', ['merge-base', base, 'HEAD'], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim();
      if (mergeBaseSha) effectiveBase = mergeBaseSha;
    } catch {
      // Si merge-base falla, usa `base` directamente
    }
  }

  const contentReader =
    options.contentReader ??
    createContentReader({
      root,
      baseRef: effectiveBase,
      headRef: options.headRef ?? null,
    });

  return selectAffected({ changedFiles, graph, rules, contentReader });
}

function formatHumanReport(result, explain) {
  const lines = [];
  lines.push(`Modo: ${result.mode} · Motivo: ${result.reason}`);
  lines.push(
    `Backend unit: ${result.totals.backendUnit.selected}/${result.totals.backendUnit.total} · ` +
      `Backend integration: ${result.totals.backendIntegration.selected}/${result.totals.backendIntegration.total} · ` +
      `Frontend: ${result.totals.frontend.selected}/${result.totals.frontend.total} · ` +
      `Shared: ${result.totals.shared.selected}/${result.totals.shared.total}`,
  );
  lines.push(`E2E: ${result.selection.e2e.scope} (${result.selection.e2e.reason})`);

  if (explain && result.explain.length > 0) {
    lines.push('\nDetalle (--explain):');
    for (const item of result.explain) {
      lines.push(`  - ${item.target}: ${item.reason}`);
    }
  }
  return lines.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = parseArgs(process.argv.slice(2));
    const result = runSelection({ base: args.base });
    if (args.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(formatHumanReport(result, args.explain));
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
