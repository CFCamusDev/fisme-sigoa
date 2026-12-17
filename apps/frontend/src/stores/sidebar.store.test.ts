import { afterEach, describe, expect, it } from 'vitest';
import { resetSidebarForTests, useSidebarStore } from './sidebar.store';

afterEach(() => {
  resetSidebarForTests();
});

describe('useSidebarStore', () => {
  it('opens, closes and toggles the mobile menu idempotently', () => {
    const store = useSidebarStore.getState();
    store.open();
    store.open();
    expect(useSidebarStore.getState().mobileOpen).toBe(true);
    store.toggle();
    expect(useSidebarStore.getState().mobileOpen).toBe(false);
    store.close();
    store.close();
    expect(useSidebarStore.getState().mobileOpen).toBe(false);
  });

  it('numbers each group request so it is processed once', () => {
    const store = useSidebarStore.getState();
    store.expandGroup('academico');
    expect(useSidebarStore.getState().groupRequest).toEqual({ groupId: 'academico', seq: 1 });
    store.expandGroup('academico');
    expect(useSidebarStore.getState().groupRequest).toEqual({ groupId: 'academico', seq: 2 });
  });

  it('resets to the initial state', () => {
    useSidebarStore.getState().open();
    useSidebarStore.getState().expandGroup('inicio');
    resetSidebarForTests();
    expect(useSidebarStore.getState().mobileOpen).toBe(false);
    expect(useSidebarStore.getState().groupRequest).toBeNull();
  });
});
