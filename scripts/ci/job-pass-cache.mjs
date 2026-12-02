import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_INPUTS_PATH = path.join(__dirname, 'job-inputs.json');

function toPosix(p) {
  return String(p ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * Convierte un glob sencillo (`**`, `*`, `?`) en una expresión regular POSIX.
 * @param {string} pattern
 */
export function globToRegExp(pattern) {
  const norm = toPosix(pattern);
  let regex = '^';
  for (let i = 0; i < norm.length; i += 1) {
    const ch = norm[i];
    if (ch === '*') {
      if (norm[i + 1] === '*') {
        if (norm[i + 2] === '/') {
          regex += '(?:.*/)?';
          i += 2;
        } else {
          regex += '.*';
          i += 1;
        }
      } else {
        regex += '[^/]*';
      }
    } else if (ch === '?') {
      regex += '[^/]';
    } else if ('\\^$.|+()[]{}'.includes(ch)) {
      regex += `\\${ch}`;
    } else {
      regex += ch;
    }
  }
  regex += '$';
  return new RegExp(regex);
}

/**
 * Decide si la caché de aprobado por job está habilitada para el evento actual.
 */
export function shouldUsePassCache({
  eventName = '',
  headRef = '',
  labels = [],
  forceAll = false,
}) {
  if (eventName !== 'pull_request') return false;
  if (String(headRef).startsWith('release/')) return false;
  if (forceAll) return false;
  if (Array.isArray(labels) && labels.includes('force-all')) return false;
  return true;
}

/**
 * Parsea líneas de `git ls-files -s` (`<mode> <oid> <stage>\t<path>`).
 * @param {string} raw
 */
export function parseGitLsFilesStage(raw) {
  const entries = [];
  for (const line of String(raw ?? '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const tabIdx = line.indexOf('\t');
    if (tabIdx === -1) continue;
    const meta = line.slice(0, tabIdx).trim().split(/\s+/);
    const filePath = toPosix(line.slice(tabIdx + 1).trim());
    if (meta.length >= 2 && filePath) {
      entries.push({ mode: meta[0], oid: meta[1], path: filePath });
    }
  }
  return entries;
}

/**
 * Calcula el hash SHA-256 estable de las entradas declaradas de un job a partir de `git ls-files -s`.
 */
export function computeJobPassHash({ job, shard = null, inputsConfig, lsFilesLines }) {
  const jobSpec = inputsConfig?.jobs?.[job];
  if (!jobSpec) {
    throw new Error(`Job desconocido en job-inputs.json: "${job}".`);
  }
  const regexes = (jobSpec.inputs ?? []).map(globToRegExp);
  const parsed = Array.isArray(lsFilesLines) ? lsFilesLines : parseGitLsFilesStage(lsFilesLines);
  const matched = parsed
    .filter((entry) => regexes.some((re) => re.test(entry.path)))
    .sort((a, b) => a.path.localeCompare(b.path));

  const hash = crypto.createHash('sha256');
  hash.update(`job=${job};shard=${shard ?? ''}\n`);
  for (const entry of matched) {
    hash.update(`${entry.mode} ${entry.oid} ${entry.path}\n`);
  }
  return {
    hash: hash.digest('hex'),
    matchedCount: matched.length,
    passDir: shard ? `${jobSpec.passDir}-${shard}` : jobSpec.passDir,
  };
}

export function buildPassCacheKey({ job, shard = null, hash }) {
  return `pass-${job}${shard ? `-${shard}` : ''}-${String(hash).slice(0, 16)}`;
}

export function formatPassCacheSummary({ runId, hash }) {
  return `aprobado por caché (run #${runId}, hash ${String(hash).slice(0, 12)})`;
}

export function loadJobInputsConfig(inputsPath = DEFAULT_INPUTS_PATH) {
  return JSON.parse(fs.readFileSync(inputsPath, 'utf8'));
}

function appendGithubOutput(filePath, key, value) {
  if (!filePath) return;
  fs.appendFileSync(filePath, `${key}=${value}\n`, 'utf8');
}

function main() {
  const argv = process.argv.slice(2);
  let job = '';
  let shard = null;
  let mode = 'write-key';
  let runId = process.env.GITHUB_RUN_ID || '0';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--job') {
      job = argv[++i] ?? '';
    } else if (arg === '--shard') {
      shard = argv[++i] ?? null;
    } else if (arg === '--write-pass') {
      mode = 'write-pass';
    } else if (arg === '--print-summary') {
      mode = 'print-summary';
    } else if (arg === '--write-key') {
      mode = 'write-key';
    } else if (arg === '--run-id') {
      runId = argv[++i] ?? runId;
    }
  }

  const inputsConfig = loadJobInputsConfig();
  const rawLs = execFileSync('git', ['ls-files', '-s'], {
    cwd: DEFAULT_ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  const lsFilesLines = parseGitLsFilesStage(rawLs);
  const { hash, passDir, matchedCount } = computeJobPassHash({
    job,
    shard,
    inputsConfig,
    lsFilesLines,
  });
  const key = buildPassCacheKey({ job, shard, hash });
  const passJsonPath = path.join(DEFAULT_ROOT, passDir, 'pass.json');

  if (mode === 'write-key') {
    let labels = [];
    try {
      labels = JSON.parse(process.env.PR_LABELS || '[]');
    } catch {
      labels = [];
    }
    const enabled = shouldUsePassCache({
      eventName: process.env.GITHUB_EVENT_NAME || '',
      headRef: process.env.GITHUB_HEAD_REF || '',
      labels,
    });
    appendGithubOutput(process.env.GITHUB_OUTPUT, 'enabled', String(enabled));
    appendGithubOutput(process.env.GITHUB_OUTPUT, 'key', key);
    appendGithubOutput(process.env.GITHUB_OUTPUT, 'hash', hash);
    appendGithubOutput(process.env.GITHUB_OUTPUT, 'pass_dir', passDir);
    console.log(JSON.stringify({ enabled, key, hash, passDir, matchedCount }));
  } else if (mode === 'write-pass') {
    fs.mkdirSync(path.dirname(passJsonPath), { recursive: true });
    fs.writeFileSync(
      passJsonPath,
      `${JSON.stringify({ job, shard, runId, hash, createdAt: new Date().toISOString() }, null, 2)}\n`,
      'utf8',
    );
  } else if (mode === 'print-summary') {
    const data = fs.existsSync(passJsonPath)
      ? JSON.parse(fs.readFileSync(passJsonPath, 'utf8'))
      : { runId: 'desconocido', hash };
    const msg = formatPassCacheSummary({ runId: data.runId, hash: data.hash });
    console.log(msg);
    if (process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- **${job}**: ${msg}\n`, 'utf8');
    }
  }
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main();
}
