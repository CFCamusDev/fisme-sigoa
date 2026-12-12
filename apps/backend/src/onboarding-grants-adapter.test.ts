import { describe, expect, it, vi } from 'vitest';
import { createOnboardingGrantsReader } from './onboarding-grants-adapter.js';

describe('onboarding grants adapter (HU-095)', () => {
  it('lists the effective grants of the actor and nothing else', async () => {
    const execute = vi.fn().mockResolvedValue({
      permissions: [
        { code: 'resultado.ver', scope: 'GLOBAL', extra: 'ignored' },
        { code: 'instrumento.editar', scope: 'OWN' },
      ],
    });
    const reader = createOnboardingGrantsReader({ myPermissions: { execute } });

    await expect(reader.listGrants('u1')).resolves.toEqual([
      { code: 'resultado.ver', scope: 'GLOBAL' },
      { code: 'instrumento.editar', scope: 'OWN' },
    ]);
    expect(execute).toHaveBeenCalledWith({ actorId: 'u1' });
  });
});
