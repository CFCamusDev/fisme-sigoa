import { describe, expect, it, vi } from 'vitest';
import * as permissionGuard from '@/lib/permission-guard';
import { Route } from './mis-cursos';

describe('MyCoursesRoute (/mis-cursos)', () => {
  it('requires academico.ver with OWN scope', async () => {
    expect(typeof Route.options.beforeLoad).toBe('function');
    const spy = vi.spyOn(permissionGuard, 'guardPermission').mockResolvedValueOnce(undefined);
    try {
      await (Route.options.beforeLoad as () => Promise<void>)();
      expect(spy).toHaveBeenCalledWith('academico.ver', 'OWN');
    } finally {
      spy.mockRestore();
    }
  });
});
