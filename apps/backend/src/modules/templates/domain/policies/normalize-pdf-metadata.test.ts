import { describe, expect, it } from 'vitest';
import { normalizePdfMetadata } from './normalize-pdf-metadata.js';

describe('normalizePdfMetadata (HU-096, T-096-54)', () => {
  const fixedDate = new Date('2026-12-10T18:45:30.000Z');
  const seed = 'minutes-1:2026-12-10T18:45:30.000Z';

  it('replaces CreationDate, ModDate and trailer ID with exact-length deterministic values preserving xref offsets', () => {
    const body = '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n';
    const makeSamplePdf = (timestamp: string, idA: string, idB: string): Buffer => {
      const infoObj = `2 0 obj\n<< /Creator (Chromium) /CreationDate (${timestamp}) /ModDate (${timestamp}) >>\nendobj\n`;
      const trailer = `xref\n0 3\n0000000000 65535 f \ntrailer\n<< /Size 3 /ID [<${idA}><${idB}>] >>\nstartxref\n${body.length + infoObj.length}\n%%EOF\n`;
      return Buffer.from(`${body}${infoObj}${trailer}`, 'latin1');
    };

    const pdfRun1 = makeSamplePdf(
      "D:20261215010203+00'00'",
      'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
    );
    const pdfRun2 = makeSamplePdf(
      "D:20261216091011+00'00'",
      '11111111111111111111111111111111',
      '22222222222222222222222222222222',
    );

    const normalized1 = normalizePdfMetadata(pdfRun1, { date: fixedDate, seed });
    const normalized2 = normalizePdfMetadata(pdfRun2, { date: fixedDate, seed });

    expect(normalized1.length).toBe(pdfRun1.length);
    expect(normalized2.length).toBe(pdfRun2.length);
    expect(normalized1.equals(normalized2)).toBe(true);

    const text = normalized1.toString('latin1');
    expect(text).toContain("/CreationDate (D:20261210184530+00'00')");
    expect(text).toContain("/ModDate (D:20261210184530+00'00')");
    expect(text).not.toContain('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    expect(text).toContain(
      `startxref\n${body.length + "2 0 obj\n<< /Creator (Chromium) /CreationDate (D:20261210184530+00'00') /ModDate (D:20261210184530+00'00') >>\nendobj\n".length}\n`,
    );
  });

  it('acts as a no-op when the PDF has no metadata tokens', () => {
    const raw = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n', 'latin1');

    const result = normalizePdfMetadata(raw, { date: fixedDate, seed });

    expect(result.equals(raw)).toBe(true);
    expect(result).not.toBe(raw);
  });

  it('only inspects the 16 KiB head and 64 KiB tail and ignores false matches in middle streams', () => {
    const headPadding = Buffer.alloc(20_000, 0x20);
    const middleFake = Buffer.from(
      "/CreationDate (D:20200101000000+00'00') /ID [<0000000000000000><1111111111111111>]",
      'latin1',
    );
    const tailPadding = Buffer.alloc(70_000, 0x20);
    const tail = Buffer.from("\n/CreationDate (D:20261216112233+00'00')\n%%EOF\n", 'latin1');
    const synthetic = Buffer.concat([headPadding, middleFake, tailPadding, tail]);

    const result = normalizePdfMetadata(synthetic, { date: fixedDate, seed });
    const resultText = result.toString('latin1');

    expect(resultText.slice(headPadding.length, headPadding.length + middleFake.length)).toBe(
      middleFake.toString('latin1'),
    );
    expect(resultText.slice(headPadding.length + middleFake.length + tailPadding.length)).toContain(
      "/CreationDate (D:20261210184530+00'00')",
    );
  });
});
