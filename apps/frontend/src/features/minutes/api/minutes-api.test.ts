import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api-error';
import { server } from '@/test/msw/server';
import { makeMinutes } from '../test/minutes-fixtures';
import { generateMinutes, getSessionMinutes } from './minutes-api';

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
