import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api-error';
import { server } from '@/test/msw/server';
import { makeMinutes } from '../test/minutes-fixtures';
import {
  correctMinutes,
  editMinutes,
  generateMinutes,
  getMinutesById,
  getSessionMinutes,
  returnMinutesToDraft,
  signMinutes,
  submitMinutesForReview,
} from './minutes-api';

describe('minutes API client (HU-042, T-042-13)', () => {
  it('parses the minutes of a session', async () => {
    server.use(http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(makeMinutes())));

    const minutes = await getSessionMinutes('sess-1');

    expect(minutes?.number).toBe('AM-EPIS-01/2026');
    expect(minutes?.templateVersion.number).toBe(2);
  });

  it('returns null when the session has no minutes yet (404)', async () => {
    server.use(
      http.get('*/sessions/sess-1/minutes', () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'La sesión todavía no tiene un acta.' } },
          { status: 404 },
        ),
      ),
    );

    await expect(getSessionMinutes('sess-1')).resolves.toBeNull();
  });

  it('propagates other errors such as 403', async () => {
    server.use(
      http.get('*/sessions/sess-1/minutes', () =>
        HttpResponse.json(
          { error: { code: 'FORBIDDEN', message: 'Sin permiso.' } },
          { status: 403 },
        ),
      ),
    );

    const error = await getSessionMinutes('sess-1').catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(403);
  });

  it('rejects a response that does not match the contract', async () => {
    server.use(http.get('*/sessions/sess-1/minutes', () => HttpResponse.json({ id: 'min-1' })));

    await expect(getSessionMinutes('sess-1')).rejects.toThrow();
  });

  it('posts an empty body and parses the created minutes', async () => {
    let body: unknown = null;
    server.use(
      http.post('*/sessions/sess-1/minutes', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(makeMinutes(), { status: 201 });
      }),
    );

    const minutes = await generateMinutes('sess-1');

    expect(body).toEqual({});
    expect(minutes.status).toBe('DRAFT');
  });
});

describe('editMinutes (HU-043, T-043-06)', () => {
  const body = {
    expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
    agenda: ['Punto'],
    contributions: [{ kind: 'OE' as const, code: 'OEP1', text: 'Aporte' }],
  };

  it('sends the body to PATCH /minutes/:id and parses the response', async () => {
    let received: unknown;
    server.use(
      http.patch('*/minutes/min-1', async ({ request }) => {
        received = await request.json();
        return HttpResponse.json(makeMinutes({ updatedAt: '2026-12-12T09:00:00.000Z' }));
      }),
    );

    const minutes = await editMinutes('min-1', body);

    expect(received).toEqual(body);
    expect(minutes.updatedAt).toBe('2026-12-12T09:00:00.000Z');
  });

  it('does not send a body that carries results', async () => {
    const withResults = { ...body, results: [] } as unknown as typeof body;

    await expect(editMinutes('min-1', withResults)).rejects.toThrow();
  });

  it('propagates a 409 conflict', async () => {
    server.use(
      http.patch('*/minutes/min-1', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'El acta cambió.' } },
          { status: 409 },
        ),
      ),
    );

    const error = await editMinutes('min-1', body).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(409);
  });
});

describe('submitMinutesForReview and returnMinutesToDraft (HU-044, T-044-08)', () => {
  it('posts expectedUpdatedAt to /minutes/:id/review and parses the updated minutes', async () => {
    let received: unknown;
    const inReview = makeMinutes({
      status: 'IN_REVIEW',
      reviewSnapshot: {
        frozenAt: '2026-12-12T09:00:00.000Z',
        signers: [{ fullName: 'Dra. Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' }],
        evidences: [],
        omittedEvidenceCount: 0,
      },
    });
    server.use(
      http.post('*/minutes/min-1/review', async ({ request }) => {
        received = await request.json();
        return HttpResponse.json(inReview);
      }),
    );

    const result = await submitMinutesForReview('min-1', {
      expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
    });

    expect(received).toEqual({ expectedUpdatedAt: '2026-12-11T10:30:00.000Z' });
    expect(result.status).toBe('IN_REVIEW');
    expect(result.reviewSnapshot?.signers).toHaveLength(1);
  });

  it('posts comment and expectedUpdatedAt to /minutes/:id/return and rejects blank comment', async () => {
    await expect(
      returnMinutesToDraft('min-1', {
        expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
        comment: '   ',
      }),
    ).rejects.toThrow();

    let received: unknown;
    const returned = makeMinutes({ status: 'DRAFT', returnComment: 'Corregir punto 2' });
    server.use(
      http.post('*/minutes/min-1/return', async ({ request }) => {
        received = await request.json();
        return HttpResponse.json(returned);
      }),
    );

    const result = await returnMinutesToDraft('min-1', {
      expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
      comment: '  Corregir punto 2  ',
    });

    expect(received).toEqual({
      expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
      comment: 'Corregir punto 2',
    });
    expect(result.returnComment).toBe('Corregir punto 2');
  });

  it('signs minutes sending the pdf as a binary body with expectedUpdatedAt in the query (HU-045)', async () => {
    let contentType: string | null = null;
    let expectedUpdatedAt: string | null = null;
    let size = 0;
    const signed = makeMinutes({
      status: 'SIGNED',
      signature: {
        signedAt: '2026-12-14T16:45:00.000Z',
        signedById: 'user-pres',
        sha256: 'a'.repeat(64),
        sizeBytes: 9,
      },
    });
    server.use(
      http.post('*/minutes/min-1/sign', async ({ request }) => {
        contentType = request.headers.get('content-type');
        expectedUpdatedAt = new URL(request.url).searchParams.get('expectedUpdatedAt');
        size = (await request.arrayBuffer()).byteLength;
        return HttpResponse.json(signed, { status: 201 });
      }),
    );
    const file = new File(['%PDF-1.4\n'], 'acta.pdf', { type: 'application/pdf' });

    const result = await signMinutes('min-1', file, {
      expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
    });

    expect(contentType).toBe('application/pdf');
    expect(expectedUpdatedAt).toBe('2026-12-11T10:30:00.000Z');
    expect(size).toBe(file.size);
    expect(result.signature?.sha256).toBe('a'.repeat(64));
    await expect(signMinutes('min-1', file, { expectedUpdatedAt: 'ayer' })).rejects.toThrow();
  });
});

describe('correctMinutes and getMinutesById (HU-046)', () => {
  it('posts the trimmed reason to /minutes/:id/correct and parses the correction', async () => {
    let body: unknown;
    const correction = makeMinutes({
      id: 'min-2',
      correctedMinutesId: 'min-1',
      correctionReason: 'Fecha errónea',
    });
    server.use(
      http.post('*/minutes/min-1/correct', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(correction, { status: 201 });
      }),
    );

    const result = await correctMinutes('min-1', { reason: '  Fecha errónea  ' });

    expect(body).toEqual({ reason: 'Fecha errónea' });
    expect(result.correctedMinutesId).toBe('min-1');
    expect(result.correctionReason).toBe('Fecha errónea');
  });

  it('rejects a blank reason without calling the server', async () => {
    let called = false;
    server.use(
      http.post('*/minutes/min-1/correct', () => {
        called = true;
        return HttpResponse.json(makeMinutes(), { status: 201 });
      }),
    );

    await expect(correctMinutes('min-1', { reason: '   ' })).rejects.toThrow();

    expect(called).toBe(false);
  });

  it('propagates a 409 conflict when the minutes already have a correction', async () => {
    server.use(
      http.post('*/minutes/min-1/correct', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'El acta ya tiene una corrección.' } },
          { status: 409 },
        ),
      ),
    );

    const error = await correctMinutes('min-1', { reason: 'Motivo' }).catch(
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(409);
  });

  it('reads a voided original with the link to its correction', async () => {
    server.use(
      http.get('*/minutes/min-1', () =>
        HttpResponse.json(makeMinutes({ status: 'VOIDED', replacedByMinutesId: 'min-2' })),
      ),
    );

    const minutes = await getMinutesById('min-1');

    expect(minutes.status).toBe('VOIDED');
    expect(minutes.replacedByMinutesId).toBe('min-2');
  });

  it('propagates a 404 for unknown minutes', async () => {
    server.use(
      http.get('*/minutes/missing', () =>
        HttpResponse.json({ error: { code: 'NOT_FOUND', message: 'No existe.' } }, { status: 404 }),
      ),
    );

    const error = await getMinutesById('missing').catch((caught: unknown) => caught);

    expect((error as ApiError).status).toBe(404);
  });
});
