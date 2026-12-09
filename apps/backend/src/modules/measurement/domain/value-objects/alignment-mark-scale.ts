import { InvalidMarkScaleError, MarkScaleInUseError } from '../errors/alignment-errors.js';

export const DEFAULT_ALIGNMENT_MARK_SCALE = ['X'] as const;
export const MARK_SCALE_MAX_LABELS = 6;
export const MARK_LABEL_MAX_LENGTH = 20;

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) {
      return true;
    }
  }
  return false;
}

/** Objeto de valor inmutable para la escala de marcas de la matriz de alineamiento (RN-080). */
export class AlignmentMarkScale {
  private readonly labels: readonly string[];
  private readonly labelSet: ReadonlySet<string>;

  private constructor(labels: readonly string[]) {
    this.labels = Object.freeze([...labels]);
    this.labelSet = new Set(labels);
  }

  static create(rawLabels?: readonly string[]): AlignmentMarkScale {
    const source = rawLabels === undefined ? DEFAULT_ALIGNMENT_MARK_SCALE : rawLabels;

    if (!Array.isArray(source)) {
      throw new InvalidMarkScaleError('La escala de marcas debe ser una lista de etiquetas.');
    }

    if (source.length < 1 || source.length > MARK_SCALE_MAX_LABELS) {
      throw new InvalidMarkScaleError(
        `La escala de marcas debe tener entre 1 y ${MARK_SCALE_MAX_LABELS} etiquetas.`,
      );
    }

    const normalized: string[] = [];
    const seenLower = new Set<string>();

    for (const raw of source) {
      if (typeof raw !== 'string') {
        throw new InvalidMarkScaleError('Cada etiqueta de la escala de marcas debe ser texto.');
      }

      const trimmed = raw.trim();
      if (trimmed.length === 0 || trimmed.length > MARK_LABEL_MAX_LENGTH) {
        throw new InvalidMarkScaleError(
          `Cada etiqueta de la escala debe tener entre 1 y ${MARK_LABEL_MAX_LENGTH} caracteres.`,
        );
      }

      if (hasControlCharacters(trimmed)) {
        throw new InvalidMarkScaleError(
          'Las etiquetas de la escala no pueden contener caracteres de control.',
        );
      }

      const key = trimmed.toLowerCase();
      if (seenLower.has(key)) {
        throw new InvalidMarkScaleError(
          `La etiqueta «${trimmed}» está duplicada en la escala de marcas.`,
        );
      }

      seenLower.add(key);
      normalized.push(trimmed);
    }

    return new AlignmentMarkScale(normalized);
  }

  contains(mark: string): boolean {
    return this.labelSet.has(mark);
  }

  assertCovers(marksInUse: readonly string[]): void {
    for (const mark of marksInUse) {
      if (!this.labelSet.has(mark)) {
        throw new MarkScaleInUseError(mark);
      }
    }
  }

  toLabels(): readonly string[] {
    return [...this.labels];
  }

  equals(other: AlignmentMarkScale): boolean {
    if (this.labels.length !== other.labels.length) {
      return false;
    }
    return this.labels.every((label, index) => label === other.labels[index]);
  }
}
