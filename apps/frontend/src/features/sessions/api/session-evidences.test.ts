import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { makeSessionEvidence } from '../test/sessions-fixtures';
import {
  addSessionEvidenceLink,
  deleteSessionEvidence,
  listSessionEvidences,
  uploadSessionEvidence,
} from './session-evidences';

describe('session evidences API client (HU-041, T-041-16)', () => {
  it('parses the evidence list', async () => {
    server.use(
      http.get('*/sessions/sess-1/evidences', () =>
        HttpResponse.json({ items: [makeSessionEvidence()] }),
      ),
    );

    const response = await listSessionEvidences('sess-1');

    expect(response.items.map((item) => item.id)).toEqual(['evi-1']);
  });

  it('rejects a list response that does not match the contract', async () => {
    server.use(
      http.get('*/sessions/sess-1/evidences', () =>
        HttpResponse.json({ items: [{ id: 'evi-1' }] }),
      ),
    );

    await expect(listSessionEvidences('sess-1')).rejects.toThrow();
  });

  it('posts the file as binary body with its type and the metadata in the query', async () => {
    let seen: { type: string | null; query: URLSearchParams; size: number } | null = null;
    server.use(
      http.post('*/sessions/sess-1/evidences', async ({ request }) => {
        seen = {
          type: request.headers.get('content-type'),
          query: new URL(request.url).searchParams,
          size: (await request.arrayBuffer()).byteLength,
        };
        return HttpResponse.json(makeSessionEvidence(), { status: 201 });
      }),
    );
    const file = new File([new Uint8Array(2048)], 'foto.jpg', { type: 'image/jpeg' });

    const dto = await uploadSessionEvidence({
      sessionId: 'sess-1',
      file,
      kind: 'PHOTO',
      description: 'Foto del grupo',
    });

    expect(dto.sha256).toHaveLength(64);
    expect(seen).not.toBeNull();
    expect(seen!.type).toBe('image/jpeg');
    expect(seen!.query.get('kind')).toBe('PHOTO');
    expect(seen!.query.get('description')).toBe('Foto del grupo');
    expect(seen!.query.get('fileName')).toBe('foto.jpg');
    expect(seen!.size).toBe(2048);
  });

  it('posts a link as json and parses the link evidence', async () => {
    let body: unknown = null;
    server.use(
      http.post('*/sessions/sess-1/evidences/links', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          makeSessionEvidence({
            id: 'evi-link',
            kind: 'LINK',
            url: 'https://meet.example.test/grabacion',
            fileName: null,
            mimeType: null,
            sizeBytes: null,
            sha256: null,
          }),
          { status: 201 },
        );
      }),
    );

    const dto = await addSessionEvidenceLink({
      sessionId: 'sess-1',
      url: 'https://meet.example.test/grabacion',
      description: 'Grabación',
    });

    expect(body).toEqual({ url: 'https://meet.example.test/grabacion', description: 'Grabación' });
    expect(dto).toMatchObject({ kind: 'LINK', fileName: null, sha256: null });
  });

  it('deletes an evidence by id', async () => {
    let called = false;
    server.use(
      http.delete('*/evidences/evi-1', () => {
        called = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await deleteSessionEvidence('evi-1');

    expect(called).toBe(true);
  });
});
