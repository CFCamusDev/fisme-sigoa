import fs from 'node:fs';
import zlib from 'node:zlib';
import { expect, test } from './support/test';
import { expectNoContrastViolations } from './support/contrast';
import { loginAsTestUser } from './support/seed-user';
import { getWorkerSeeder } from './support/seeder';

function makeValidPng(fillByte: number): Buffer {
  const width = 40;
  const height = 40;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = 1 + width * 4;
  const raw = Buffer.alloc(stride * height, fillByte);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0;
  }
  const idat = zlib.deflateSync(raw, { level: 0 });
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer): number => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      c = crcTable[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function readDownloadBytes(download: { path: () => Promise<string> }): Promise<Buffer> {
  const filePath = await download.path();
  return fs.readFileSync(filePath);
}

test.describe('Evidencia fotográfica congelada y PDF del acta (HU-093, T-093-21)', () => {
  test.setTimeout(60_000);

  test('uploads two photos, freezes them on review, downloads a heavier PDF and locks deletion', async ({
    page,
  }) => {
    const { sessionId } = await getWorkerSeeder().seedMinutesSession();
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await loginAsTestUser(page, { roles: ['COMMITTEE_PRESIDENT'] });

    // 1. Generar acta sin fotos y descargar PDF base
    await page.goto(`/sesiones/${sessionId}/acta`);
    const [generateRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/sessions/${sessionId}/minutes`) && res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Generar acta' }).click(),
    ]);
    expect(generateRes.status()).toBe(201);

    const [emptyDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 25_000 }),
      page.getByRole('button', { name: 'Descargar PDF' }).click(),
    ]);
    const emptyPdfBytes = await readDownloadBytes(emptyDownload);
    expect(emptyPdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // 2. Ir a /sesiones, abrir el panel de evidencias y subir dos PNG
    await page.goto('/sesiones');
    const evidencesButton = page.getByRole('button', { name: 'Evidencias' }).first();
    await expect(evidencesButton).toBeVisible();
    await evidencesButton.click();
    await expect(page.getByRole('region', { name: 'Evidencias de la sesión' })).toBeVisible();

    for (const [idx, desc] of ['Foto inicial E2E', 'Captura de acuerdos E2E'].entries()) {
      await page.getByLabel('Archivo').setInputFiles({
        name: `evidencia-${idx + 1}.png`,
        mimeType: 'image/png',
        buffer: makeValidPng(idx === 0 ? 0x55 : 0xaa),
      });
      await page.getByLabel('Descripción', { exact: true }).fill(desc);
      const [uploadRes] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes(`/sessions/${sessionId}/evidences`) &&
            res.request().method() === 'POST',
        ),
        page.getByRole('button', { name: 'Subir evidencia' }).click(),
      ]);
      expect(uploadRes.status()).toBe(201);
      await expect(page.getByText(desc)).toBeVisible();
    }

    // 3. Volver al acta, enviar a revisión, verificar sección y descargar PDF con fotos
    await page.goto(`/sesiones/${sessionId}/acta`);
    const [reviewRes] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().endsWith('/review') && res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Enviar a revisión' }).click(),
    ]);
    expect(reviewRes.status()).toBe(200);

    await expect(page.getByRole('heading', { name: 'Evidencias fotográficas' })).toBeVisible();
    await expect(page.getByText('Foto inicial E2E')).toBeVisible();
    await expect(page.getByText('Captura de acuerdos E2E')).toBeVisible();

    const [frozenDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 25_000 }),
      page.getByRole('button', { name: 'Descargar PDF' }).click(),
    ]);
    const frozenPdfBytes = await readDownloadBytes(frozenDownload);
    expect(frozenPdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(frozenPdfBytes.byteLength).toBeGreaterThan(emptyPdfBytes.byteLength);

    await expectNoContrastViolations(page, {
      screen: 'Acta con evidencias congeladas (escritorio)',
    });

    // 4. Volver a /sesiones, verificar etiqueta En acta y botón Eliminar con aria-disabled
    await page.goto('/sesiones');
    const evidencesButtonAfter = page.getByRole('button', { name: 'Evidencias' }).first();
    await expect(evidencesButtonAfter).toBeVisible();
    const [listRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes(`/sessions/${sessionId}/evidences`) &&
          res.request().method() === 'GET',
      ),
      evidencesButtonAfter.click(),
    ]);
    expect(listRes.status()).toBe(200);

    await expect(page.getByText('En acta', { exact: true })).toHaveCount(2);
    const deleteButtons = page.getByRole('button', { name: /^Eliminar evidencia / });
    await expect(deleteButtons).toHaveCount(2);
    await expect(deleteButtons.first()).toHaveAttribute('aria-disabled', 'true');
    await expect(
      page.getByText('La evidencia forma parte de un acta en revisión o firmada'),
    ).toHaveCount(2);

    await expectNoContrastViolations(page, {
      screen: 'Panel de evidencias congeladas (escritorio)',
    });

    expect(pageErrors).toEqual([]);
  });
});
