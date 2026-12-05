import { describe, expect, it } from 'vitest';
import {
  MINUTES_EVIDENCE_ALLOWED_KINDS,
  MINUTES_EVIDENCE_ALLOWED_MIME_TYPES,
  MINUTES_EVIDENCE_MAX_IMAGE_BYTES,
  MINUTES_EVIDENCE_MAX_IMAGES,
} from './minutes-evidence.js';

describe('minutes evidence limits (HU-093)', () => {
  it('fixes the technical render limits for images in minutes PDFs', () => {
    expect(MINUTES_EVIDENCE_MAX_IMAGES).toBe(10);
    expect(MINUTES_EVIDENCE_MAX_IMAGE_BYTES).toBe(3_145_728);
    expect(MINUTES_EVIDENCE_ALLOWED_KINDS).toEqual(['PHOTO', 'SCREENSHOT']);
    expect(MINUTES_EVIDENCE_ALLOWED_MIME_TYPES).toEqual(['image/jpeg', 'image/png']);
  });
});
