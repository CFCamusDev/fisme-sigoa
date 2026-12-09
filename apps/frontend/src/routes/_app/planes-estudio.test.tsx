import { describe, expect, it, vi } from 'vitest';
import * as permissionGuard from '@/lib/permission-guard';
import { Route } from './planes-estudio';

describe('StudyPlansRoute (/planes-estudio)', () => {
  it('requires academico.ver', async () => {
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
