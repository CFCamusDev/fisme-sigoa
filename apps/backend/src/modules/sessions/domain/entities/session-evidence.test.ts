import { describe, expect, it } from 'vitest';
import { InvalidSessionEvidenceError } from '../errors/invalid-session-evidence-error.js';
import { SessionEvidence, type CreateFileEvidenceInput } from './session-evidence.js';

function props(overrides: Partial<CreateFileEvidenceInput> = {}): CreateFileEvidenceInput {
  return {
    id: 'ev-1',
    sessionId: 'sess-1',
    kind: 'PHOTO',
    file: {
      provider: 'memory',
      publicId: 'session-evidences/a',
      url: 'https://files.example.test/a.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 2048,
      sha256: 'a'.repeat(64),
    },
    fileName: 'foto.jpg',
    description: 'Foto de la reunión',
    uploadedBy: 'user-1',
    createdAt: new Date('2026-12-02T10:00:00.000Z'),
    ...overrides,
  };
}

describe('SessionEvidence', () => {
  it('creates a photo from a jpeg and trims the text', () => {
    const evidence = SessionEvidence.create(
      props({ description: '  Foto  ', fileName: ' a.jpg ' }),
    );

    expect(evidence.description).toBe('Foto');
    expect(evidence.fileName).toBe('a.jpg');
  });

  it('accepts a screenshot png and a pdf', () => {
    const png = props({
      kind: 'SCREENSHOT',
      file: { ...props().file, mimeType: 'image/png' },
    });
    const pdf = props({ kind: 'PDF', file: { ...props().file, mimeType: 'application/pdf' } });

    expect(SessionEvidence.create(png).kind).toBe('SCREENSHOT');
    expect(SessionEvidence.create(pdf).kind).toBe('PDF');
  });

  it('rejects a pdf kind with an image and an image kind with a pdf', () => {
    expect(() => SessionEvidence.create(props({ kind: 'PDF' }))).toThrow(
      InvalidSessionEvidenceError,
    );
    expect(() =>
      SessionEvidence.create(
        props({ kind: 'PHOTO', file: { ...props().file, mimeType: 'application/pdf' } }),
      ),
    ).toThrow(InvalidSessionEvidenceError);
  });

  it('rejects an empty or over-long description and a bad file name', () => {
    expect(() => SessionEvidence.create(props({ description: '  ' }))).toThrow(
      InvalidSessionEvidenceError,
    );
    expect(() => SessionEvidence.create(props({ description: 'x'.repeat(301) }))).toThrow(
      InvalidSessionEvidenceError,
    );
    expect(() => SessionEvidence.create(props({ fileName: '' }))).toThrow(
      InvalidSessionEvidenceError,
    );
  });

  it('builds an audit snapshot with the hash and without the content', () => {
    const snapshot = SessionEvidence.create(props()).snapshot();

    expect(snapshot).toMatchObject({ id: 'ev-1', sha256: 'a'.repeat(64), kind: 'PHOTO' });
    expect(snapshot).not.toHaveProperty('url');
  });

  describe('createLink', () => {
    const link = {
      id: 'ev-2',
      sessionId: 'sess-1',
      url: ' https://meet.example.test/grabacion ',
      description: '  Grabación  ',
      uploadedBy: 'user-1',
      createdAt: new Date('2026-12-02T10:00:00.000Z'),
    };

    it('creates a link evidence without a file', () => {
      const evidence = SessionEvidence.createLink(link);

      expect(evidence.kind).toBe('LINK');
      expect(evidence.file).toBeNull();
      expect(evidence.fileName).toBeNull();
      expect(evidence.url).toBe('https://meet.example.test/grabacion');
      expect(evidence.description).toBe('Grabación');
      expect(evidence.snapshot()).toMatchObject({ kind: 'LINK', sha256: null, publicId: null });
    });

    it.each(['javascript:alert(1)', 'ftp://example.test/a', 'no es un enlace', '   '])(
      'rejects %j',
      (url) => {
        expect(() => SessionEvidence.createLink({ ...link, url })).toThrow(
          InvalidSessionEvidenceError,
        );
      },
    );

    it('rejects an empty description', () => {
      expect(() => SessionEvidence.createLink({ ...link, description: ' ' })).toThrow(
        InvalidSessionEvidenceError,
      );
    });
  });
});
