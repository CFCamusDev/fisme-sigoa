import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildMinutesRenderData, Minutes } from './modules/minutes/index.js';
import {
  buildAnnexPdfFooter,
  buildOfficialRenderData,
  InstitutionalAnnexDataProvider,
  normalizePdfMetadata,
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

function collectDiffRegions(a: Buffer, b: Buffer): readonly string[] {
  const regions: string[] = [];
  const limit = Math.min(a.length, b.length);
  let i = 0;

  while (i < limit) {
    if (a[i] !== b[i]) {
      const start = Math.max(0, i - 24);
      let end = i + 1;
      while (end < limit && (a[end] !== b[end] || end - i < 8)) {
        if (end - i > 120) {
          break;
        }
        end += 1;
      }
      const snippet = a.subarray(start, Math.min(limit, end + 24)).toString('latin1');
      regions.push(snippet.replace(/[^\x20-\x7e]/g, '.'));
      i = end + 24;
    } else {
      i += 1;
    }
  }

  return regions;
}

describe('Minutes PDF reproducibility (Chromium real, HU-096, T-096-54)', () => {
  let generator: PuppeteerPdfGenerator;
  let renderedHtml: string;
  let footerTemplate: string;
  const frozenAt = new Date('2026-12-12T09:00:00.000Z');
  const deterministicSeed = 'min-probe-1:2026-12-12T09:00:00.000Z';

  beforeAll(async () => {
    generator = new PuppeteerPdfGenerator({
      executablePath: findChromiumExecutable(),
      concurrency: 2,
    });
    // El arranque en frío de Chromium no cuenta contra el tope de render del generador (30 s).
    await generator.warmUp();
    await generator.render({ html: '<html><body><p>warmup</p></body></html>' });

    const minutes = Minutes.restore({
      id: 'min-probe-1',
      sessionId: 'sess-1',
      programId: 'prog-1',
      year: 2026,
      sequence: 1,
      number: 'AM-EPIS-01/2026',
      status: 'SIGNED',
      templateVersionId: 'tpl-acta-v1',
      content: {
        schemaVersion: 1,
        general: {
          sessionDate: '2026-12-10',
          startTime: '15:00',
          modality: 'VIRTUAL',
          meetingUrl: 'https://meet.example.test/sala',
          recordingUrl: 'https://rec.example.test/sala',
          convenedBy: 'Presidente del Comité',
        },
        agenda: [{ number: 1, item: 'Revisión de resultados' }],
        attendees: [{ number: 1, name: 'Ana Paredes', role: 'Presidente' }],
        results: [],
      },
      reviewSnapshot: {
        frozenAt: frozenAt.toISOString(),
        committeeId: 'com-1',
        signers: [
          {
            memberId: 'mem-1',
            fullName: 'Ana Paredes',
            degree: 'Dra.',
            position: 'PRESIDENT',
            userId: 'user-1',
          },
        ],
        results: [],
        evidences: [],
        omittedEvidenceCount: 0,
      },
      returnComment: null,
      signature: null,
      correctedMinutesId: null,
      correctionReason: null,
      replacedByMinutesId: null,
      createdBy: 'user-1',
      createdAt: frozenAt,
      updatedAt: frozenAt,
    });

    const acta = OFFICIAL_TEMPLATES.find((entry) => entry.code === 'ACTA');
    expect(acta).toBeDefined();

    const minutesData = buildMinutesRenderData(minutes, [], {
      items: [],
      omittedCount: 0,
      isDraftPreview: false,
    });
    const provider = new InstitutionalAnnexDataProvider();
    const provided = await provider.provide({ annexCode: 'ACTA', generatedAt: frozenAt });
    const renderData = buildOfficialRenderData(
      acta!.variables,
      {
        scalars: { ...(provided.scalars ?? {}), ...minutesData.scalars },
        collections: { ...(provided.collections ?? {}), ...minutesData.collections },
      },
      acta!.content,
    );

    renderedHtml = renderTemplateHtml(acta!.content, renderData);
    footerTemplate = buildAnnexPdfFooter({
      templateCode: 'ACTA',
      versionNumber: 1,
      generatedAt: frozenAt,
    });
  }, WARMUP_TIMEOUT_MS);

  afterAll(async () => {
    await generator.close();
  });

  const renderOptions = () => ({
    format: 'A4' as const,
    preferCSSPageSize: true,
    printBackground: true,
    displayHeaderFooter: true,
    footerTemplate,
  });

  const sha256 = (buffer: Buffer): string => createHash('sha256').update(buffer).digest('hex');

  it(
    'returns identical bytes and sha256 for repeated downloads',
    async () => {
      const firstRaw = await generator.render({ html: renderedHtml, options: renderOptions() });
      const secondRaw = await generator.render({ html: renderedHtml, options: renderOptions() });

      expect(firstRaw.length).toBe(secondRaw.length);
      for (const region of collectDiffRegions(firstRaw, secondRaw)) {
        expect(region).toMatch(/CreationDate|ModDate|\/ID/);
      }

      const first = normalizePdfMetadata(firstRaw, { date: frozenAt, seed: deterministicSeed });
      const second = normalizePdfMetadata(secondRaw, { date: frozenAt, seed: deterministicSeed });

      expect(first.equals(second)).toBe(true);
      expect(sha256(first)).toBe(sha256(second));
    },
    RENDER_BUDGET_MS,
  );

  it(
    'returns identical bytes and sha256 for concurrent and repeated downloads',
    async () => {
      const concurrentRaw = await Promise.all([
        generator.render({ html: renderedHtml, options: renderOptions() }),
        generator.render({ html: renderedHtml, options: renderOptions() }),
      ]);
      const repeatedRaw = await generator.render({ html: renderedHtml, options: renderOptions() });

      const normalized = [...concurrentRaw, repeatedRaw].map((raw) =>
        normalizePdfMetadata(raw, { date: frozenAt, seed: deterministicSeed }),
      );
      const baseline = normalized[0]!;
      const baselineHash = sha256(baseline);

      for (const candidate of normalized.slice(1)) {
        const diffRegions = collectDiffRegions(baseline, candidate);
        expect({
          sameLength: candidate.length === baseline.length,
          baselineLength: baseline.length,
          candidateLength: candidate.length,
          diffRegions,
        }).toEqual({
          sameLength: true,
          baselineLength: baseline.length,
          candidateLength: baseline.length,
          diffRegions: [],
        });
        expect(sha256(candidate)).toBe(baselineHash);
      }
    },
    RENDER_BUDGET_MS,
  );
});
