import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import zlib from 'node:zlib';
import { MINUTES_EVIDENCE_MAX_IMAGES } from '@sigoa/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildMinutesRenderData, Minutes, MinutesNumber } from './modules/minutes/index.js';
import {
  buildAnnexPdfFooter,
  buildOfficialRenderData,
  InstitutionalAnnexDataProvider,
  OFFICIAL_TEMPLATES,
  renderTemplateHtml,
} from './modules/templates/index.js';
import { PuppeteerPdfGenerator } from './shared/pdf/puppeteer-pdf-generator.js';

const WARMUP_TIMEOUT_MS = 60_000;
const RENDER_BUDGET_MS = 10_000;

function findChromiumExecutable(): string {
  if (
    process.env.PUPPETEER_EXECUTABLE_PATH &&
    fs.existsSync(process.env.PUPPETEER_EXECUTABLE_PATH)
  ) {
    return process.env.PUPPETEER_EXECUTABLE_PATH;
  }

  const candidates = [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    'No se encontró ningún ejecutable de Chromium / Chrome / Edge en el sistema. Configure PUPPETEER_EXECUTABLE_PATH.',
  );
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crcBuf]);
}

/** Genera un PNG RGBA válido de ~2.9 MiB (sin compresión) que Chromium decodifica sin red. */
function makeValidLargePng(): Buffer {
  const width = 960;
  const height = 750;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA

  const stride = 1 + width * 4;
  const raw = Buffer.alloc(stride * height, 0x7f);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0; // filter type None
  }
  const idat = zlib.deflateSync(raw, { level: 0 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

describe('Minutes PDF with 10 photos (Chromium real, HU-093, CA6, RNF-021)', () => {
  let generator: PuppeteerPdfGenerator;
  const provider = new InstitutionalAnnexDataProvider();
  const generatedAt = new Date('2026-12-10T15:00:00.000Z');

  beforeAll(async () => {
    generator = new PuppeteerPdfGenerator({
      executablePath: findChromiumExecutable(),
      noSandbox: true,
      renderTimeoutMs: 20_000,
    });
    await generator.warmUp();
  }, WARMUP_TIMEOUT_MS);

  afterAll(async () => {
    if (generator) {
      await generator.close();
    }
  });

  it(
    'renders minutes with ten photos in under ten seconds without network requests',
    async () => {
      const acta = OFFICIAL_TEMPLATES.find((item) => item.code === 'ACTA');
      expect(acta).toBeDefined();

      const largePng = makeValidLargePng();
      const minutes = Minutes.createDraft({
        id: 'min-perf-10',
        sessionId: 'sess-perf-10',
        programId: 'prog-1',
        number: MinutesNumber.of({ programCode: 'EPIS', year: 2026, sequence: 99 }),
        templateVersionId: 'tv-acta-1',
        content: {
          schemaVersion: 1,
          general: {
            sessionDate: '2026-12-10',
            startTime: '10:00',
            modality: 'IN_PERSON',
            meetingUrl: null,
            recordingUrl: null,
            convenedBy: 'Dirección EPIS',
          },
          agenda: [{ number: 1, item: 'Revisión de evidencias fotográficas' }],
          attendees: [{ number: 1, name: 'Ana Prueba', role: 'Presidente' }],
          results: [],
        },
        createdBy: 'user-1',
        createdAt: generatedAt,
      });

      const minutesData = buildMinutesRenderData(minutes, [], {
        items: Array.from({ length: MINUTES_EVIDENCE_MAX_IMAGES }, (_, idx) => ({
          caption: `Evidencia fotográfica ${idx + 1}`,
          mimeType: 'image/png' as const,
          content: largePng,
        })),
        omittedCount: 0,
        isDraftPreview: false,
      });

      const provided = await provider.provide({ annexCode: 'ACTA', generatedAt });
      const renderData = buildOfficialRenderData(
        acta!.variables,
        {
          scalars: { ...(provided.scalars ?? {}), ...minutesData.scalars },
          collections: { ...(provided.collections ?? {}), ...minutesData.collections },
        },
        acta!.content,
      );

      const html = renderTemplateHtml(acta!.content, renderData);
      expect(html).not.toMatch(/\{\{[^}]+\}\}/);
      const dataImages = html.match(/data:image\/png;base64,/g) ?? [];
      expect(dataImages.length).toBeGreaterThanOrEqual(MINUTES_EVIDENCE_MAX_IMAGES);
      expect(html).not.toMatch(/src="https?:\/\//i);

      const footerTemplate = buildAnnexPdfFooter({
        templateCode: 'ACTA',
        versionNumber: 1,
        generatedAt,
      });

      const start = performance.now();
      const pdfBuffer = await generator.render({
        html,
        options: {
          format: 'A4',
          preferCSSPageSize: true,
          printBackground: true,
          displayHeaderFooter: true,
          footerTemplate,
        },
      });
      const elapsedMs = performance.now() - start;

      expect(pdfBuffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(elapsedMs).toBeLessThan(RENDER_BUDGET_MS);
    },
    RENDER_BUDGET_MS,
  );
});
