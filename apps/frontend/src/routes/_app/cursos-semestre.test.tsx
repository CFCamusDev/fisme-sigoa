import { describe, expect, it, vi } from 'vitest';
import * as permissionGuard from '@/lib/permission-guard';
import { Route } from './cursos-semestre';

describe('CourseOfferingsRoute (/cursos-semestre)', () => {
  it('requires academico.ver with GLOBAL scope', async () => {
    expect(typeof Route.options.beforeLoad).toBe('function');
    const spy = vi.spyOn(permissionGuard, 'guardPermission').mockResolvedValueOnce(undefined);
    try {
      await (Route.options.beforeLoad as () => Promise<void>)();
      expect(spy).toHaveBeenCalledWith('academico.ver');
    } finally {
      spy.mockRestore();
    }
  });
});
