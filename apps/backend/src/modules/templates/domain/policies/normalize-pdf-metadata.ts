import { createHash } from 'node:crypto';

const HEAD_WINDOW_BYTES = 16_384;
const TAIL_WINDOW_BYTES = 65_536;

export interface NormalizePdfMetadataInput {
  readonly date: Date;
  readonly seed: string;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function fitExactLength(value: string, targetLength: number, padChar = '0'): string {
  if (targetLength <= 0) {
    return '';
  }
  if (value.length === targetLength) {
    return value;
  }
  if (value.length > targetLength) {
    return value.slice(0, targetLength);
  }
  return value.padEnd(targetLength, padChar);
}

function formatPdfDateToLength(date: Date, targetLength: number): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = pad2(date.getUTCMonth() + 1);
  const day = pad2(date.getUTCDate());
  const hours = pad2(date.getUTCHours());
  const minutes = pad2(date.getUTCMinutes());
  const seconds = pad2(date.getUTCSeconds());

  const compactUtc = `D:${year}${month}${day}${hours}${minutes}${seconds}Z`;
  if (targetLength === compactUtc.length) {
    return compactUtc;
  }

  const fullUtc = `D:${year}${month}${day}${hours}${minutes}${seconds}+00'00'`;
  if (targetLength === 24) {
    return `D:${year}${month}${day}${hours}${minutes}${seconds}Z00'00'`;
  }
  return fitExactLength(fullUtc, targetLength, ' ');
}

function deriveHexOfLength(seed: string, targetLength: number, salt: string): string {
  if (targetLength <= 0) {
    return '';
  }
  let hex = '';
  let counter = 0;
  while (hex.length < targetLength) {
    hex += createHash('sha256').update(`${seed}:${salt}:${counter}`).digest('hex');
    counter += 1;
  }
  return hex.slice(0, targetLength);
}

function deriveUuidFromSeed(seed: string, salt: string): string {
  const hex = deriveHexOfLength(seed, 32, salt);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Normaliza los metadatos variables de un PDF (fechas de creación/modificación, identificador
 * `/ID` y etiquetas XMP equivalentes) inspeccionando únicamente la cabecera (primeros 16 KiB,
 * donde Skia/Chromium suele escribir el diccionario `/Info`) y la cola (últimos 64 KiB, donde
 * suelen vivir el `trailer`, `/ID` y XMP), conservando exactamente la longitud en bytes de cada
 * campo para no desplazar la tabla `xref`.
 */
export function normalizePdfMetadata(pdf: Buffer, input: NormalizePdfMetadataInput): Buffer {
  if (pdf.length === 0) {
    return Buffer.from(pdf);
  }

  const normalized = Buffer.from(pdf);
  const windows: Array<{ readonly start: number; readonly end: number }> = [];
  const headEnd = Math.min(normalized.length, HEAD_WINDOW_BYTES);
  const tailStart = Math.max(0, normalized.length - TAIL_WINDOW_BYTES);

  if (tailStart <= headEnd) {
    windows.push({ start: 0, end: normalized.length });
  } else {
    windows.push({ start: 0, end: headEnd });
    windows.push({ start: tailStart, end: normalized.length });
  }

  for (const window of windows) {
    normalizeWindow(normalized, window.start, window.end, input);
  }

  return normalized;
}

function normalizeWindow(
  normalized: Buffer,
  windowStart: number,
  windowEnd: number,
  input: NormalizePdfMetadataInput,
): void {
  const sliceText = normalized.subarray(windowStart, windowEnd).toString('latin1');

  const dateRegex = /\/(CreationDate|ModDate)\s*\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
  for (const match of sliceText.matchAll(dateRegex)) {
    const original = match[2];
    const matchIndex = match.index;
    if (original === undefined || matchIndex === undefined || original.length === 0) {
      continue;
    }
    const openParenOffset = match[0].indexOf('(');
    if (openParenOffset < 0) {
      continue;
    }
    const contentOffset = windowStart + matchIndex + openParenOffset + 1;
    const replacement = formatPdfDateToLength(input.date, original.length);
    normalized.write(replacement, contentOffset, original.length, 'latin1');
  }

  const idRegex = /\/ID\s*\[\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*\]/g;
  for (const match of sliceText.matchAll(idRegex)) {
    const firstHex = match[1];
    const secondHex = match[2];
    const matchIndex = match.index;
    if (firstHex === undefined || secondHex === undefined || matchIndex === undefined) {
      continue;
    }
    const firstBracket = match[0].indexOf('<');
    const secondBracket = match[0].indexOf('<', firstBracket + 1);
    if (firstBracket < 0 || secondBracket < 0) {
      continue;
    }
    normalized.write(
      deriveHexOfLength(input.seed, firstHex.length, 'id-1'),
      windowStart + matchIndex + firstBracket + 1,
      firstHex.length,
      'latin1',
    );
    normalized.write(
      deriveHexOfLength(input.seed, secondHex.length, 'id-2'),
      windowStart + matchIndex + secondBracket + 1,
      secondHex.length,
      'latin1',
    );
  }

  const xmpDateRegex = /<xmp:(CreateDate|ModifyDate)>([^<]+)<\/xmp:\1>/g;
  for (const match of sliceText.matchAll(xmpDateRegex)) {
    const original = match[2];
    const matchIndex = match.index;
    if (original === undefined || matchIndex === undefined || original.length === 0) {
      continue;
    }
    const openEnd = match[0].indexOf('>');
    if (openEnd < 0) {
      continue;
    }
    const replacement = fitExactLength(input.date.toISOString(), original.length, ' ');
    normalized.write(
      replacement,
      windowStart + matchIndex + openEnd + 1,
      original.length,
      'latin1',
    );
  }

  const xmpIdRegex = /<xmpMM:(DocumentID|InstanceID)>([^<]+)<\/xmpMM:\1>/g;
  for (const match of sliceText.matchAll(xmpIdRegex)) {
    const tag = match[1];
    const original = match[2];
    const matchIndex = match.index;
    if (
      tag === undefined ||
      original === undefined ||
      matchIndex === undefined ||
      original.length === 0
    ) {
      continue;
    }
    const openEnd = match[0].indexOf('>');
    if (openEnd < 0) {
      continue;
    }
    const candidate = original.startsWith('uuid:')
      ? `uuid:${deriveUuidFromSeed(input.seed, tag)}`
      : deriveUuidFromSeed(input.seed, tag);
    const replacement = fitExactLength(candidate, original.length, '0');
    normalized.write(
      replacement,
      windowStart + matchIndex + openEnd + 1,
      original.length,
      'latin1',
    );
  }
}
