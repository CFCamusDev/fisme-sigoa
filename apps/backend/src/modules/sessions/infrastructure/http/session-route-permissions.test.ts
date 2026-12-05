import type { RequestHandler, Router } from 'express';
import { describe, expect, it } from 'vitest';
import { createExecutionSessionsRouter } from './execution-sessions.routes.js';
import { createEvidencesRouter, createSessionEvidencesRouter } from './session-evidences.routes.js';
import { createSessionsRouter } from './sessions.routes.js';

interface RouteSummary {
  readonly method: string;
  readonly path: string;
  readonly permission: string | undefined;
}

const PERMISSION_OF = new WeakMap<RequestHandler, string>();
const noop: RequestHandler = (_req, _res, next) => next();

const requirePermission = (permission: string): RequestHandler => {
  const handler: RequestHandler = (_req, _res, next) => next();
  PERMISSION_OF.set(handler, permission);
  return handler;
};

function summarize(router: Router): RouteSummary[] {
  const summaries: RouteSummary[] = [];
  const stack = (
    router as unknown as {
      stack: {
        route?: {
          path: string;
          methods: Record<string, boolean>;
          stack: { handle: RequestHandler }[];
        };
      }[];
    }
  ).stack;
  for (const layer of stack) {
    if (!layer.route) {
      continue;
    }
    const permission = layer.route.stack
      .map((entry) => PERMISSION_OF.get(entry.handle))
      .find((value) => value !== undefined);
    for (const method of Object.keys(layer.route.methods)) {
      summaries.push({ method: method.toUpperCase(), path: layer.route.path, permission });
    }
  }
  return summaries;
}

function allSessionRoutes(): RouteSummary[] {
  const common = { authenticate: noop, requirePermission };
  const controller = new Proxy({}, { get: () => noop }) as never;
  return [
    ...summarize(createSessionsRouter({ ...common, controller })),
    ...summarize(createSessionEvidencesRouter({ ...common, controller })),
    ...summarize(createEvidencesRouter({ ...common, controller })),
    ...summarize(createExecutionSessionsRouter({ ...common, controller })),
  ];
}

describe('session routes permissions (HU-092, RS-002, RNF-009)', () => {
  const routes = allSessionRoutes();

  it('discovers the attendees, convocation and evidence routes', () => {
    const keys = routes.map((route) => `${route.method} ${route.path}`);
    expect(keys).toEqual(
      expect.arrayContaining([
        'GET /:id/attendees',
        'PUT /:id/attendees',
        'GET /:id/convocations',
        'POST /:id/convocations',
        'POST /:id/convocations/retry',
        'GET /:id/evidences',
        'POST /:id/evidences',
        'POST /:id/evidences/links',
        'DELETE /:id',
        'GET /:id/sessions',
      ]),
    );
  });

  it('requires sesion.ver on every read route', () => {
    const reads = routes.filter((route) => route.method === 'GET');
    expect(reads.length).toBeGreaterThanOrEqual(4);
    for (const route of reads) {
      expect(route.permission, `${route.method} ${route.path}`).toBe('sesion.ver');
    }
  });

  it('requires sesion.editar on every write route', () => {
    const writes = routes.filter((route) => route.method !== 'GET');
    expect(writes.length).toBeGreaterThanOrEqual(7);
    for (const route of writes) {
      expect(route.permission, `${route.method} ${route.path}`).toBe('sesion.editar');
    }
  });
});
