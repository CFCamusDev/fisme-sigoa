import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { SAMPLE_SESSION_DTO, makeSessionEvidence } from '../test/sessions-fixtures';
import { SESSION_EVIDENCE_FREEZE_NOTICE } from '../lib/session-evidence-labels';
import { SessionEvidencesPanel } from './session-evidences-panel';

const EDITOR = [
  { code: 'sesion.ver', scope: 'GLOBAL' as const },
  { code: 'sesion.editar', scope: 'GLOBAL' as const },
];
const VIEWER = [{ code: 'sesion.ver', scope: 'GLOBAL' as const }];

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function mockList(items = [makeSessionEvidence()]) {
  server.use(http.get('*/sessions/sess-1/evidences', () => HttpResponse.json({ items })));
}

function renderPanel(permissions = EDITOR) {
  server.use(http.get('*/me/permissions', () => HttpResponse.json({ permissions })));
  renderWithProviders(<SessionEvidencesPanel session={SAMPLE_SESSION_DTO} onClose={vi.fn()} />, {
    permissions,
  });
}

function makeFile(name: string, type: string, size = 1024) {
  return new File([new Uint8Array(size)], name, { type });
}

describe('SessionEvidencesPanel (HU-041, T-041-16)', () => {
  it('shows the gallery with accessible thumbnails', async () => {
    mockList();
    renderPanel();

    const image = await screen.findByRole('img', { name: 'Foto del grupo reunido' });
    expect(image).toHaveAttribute('src', 'https://res.example.com/session-evidences/grupo.jpg');
    expect(screen.getByText(/grupo\.jpg/)).toBeInTheDocument();
  });

  it('shows the empty state when there are no evidences', async () => {
    mockList([]);
    renderPanel();

    expect(await screen.findByText('Sin evidencias')).toBeInTheDocument();
  });

  it('shows an error with retry when the list fails', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get('*/sessions/sess-1/evidences', () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ message: 'boom' }, { status: 500 })
          : HttpResponse.json({ items: [] });
      }),
    );
    renderPanel();

    await user.click(await screen.findByRole('button', { name: /reintentar/i }));
    expect(await screen.findByText('Sin evidencias')).toBeInTheDocument();
  });

  it('hides the upload form and delete actions without the edit permission', async () => {
    mockList();
    renderPanel(VIEWER);

    await screen.findByRole('img', { name: 'Foto del grupo reunido' });
    expect(screen.queryByRole('form', { name: 'Subir evidencia' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /eliminar evidencia/i })).not.toBeInTheDocument();
  });

  it('uploads a jpeg and shows it in the gallery', async () => {
    const user = userEvent.setup();
    const uploaded = makeSessionEvidence({ id: 'evi-2', description: 'Captura nueva' });
    let items = [makeSessionEvidence()];
    let received: { url: string; type: string | null } | null = null;
    server.use(
      http.get('*/sessions/sess-1/evidences', () => HttpResponse.json({ items })),
      http.post('*/sessions/sess-1/evidences', ({ request }) => {
        received = { url: request.url, type: request.headers.get('content-type') };
        items = [...items, uploaded];
        return HttpResponse.json(uploaded, { status: 201 });
      }),
    );
    renderPanel();
    await screen.findByRole('img', { name: 'Foto del grupo reunido' });

    await user.upload(screen.getByLabelText('Archivo'), makeFile('foto.jpg', 'image/jpeg'));
    await user.type(screen.getByLabelText('Descripción'), 'Captura nueva');
    await user.click(screen.getByRole('button', { name: 'Subir evidencia' }));

    expect(await screen.findByRole('img', { name: 'Captura nueva' })).toBeInTheDocument();
    expect(await screen.findByText('La evidencia se subió correctamente.')).toBeInTheDocument();
    expect(received).not.toBeNull();
    expect(received!.type).toBe('image/jpeg');
    const query = new URL(received!.url).searchParams;
    expect(query.get('kind')).toBe('PHOTO');
    expect(query.get('description')).toBe('Captura nueva');
    expect(query.get('fileName')).toBe('foto.jpg');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Subir evidencia' })).toBeEnabled(),
    );
  });

  it('rejects a disallowed file before sending it', async () => {
    const user = userEvent.setup({ applyAccept: false });
    mockList([]);
    const post = vi.fn();
    server.use(
      http.post('*/sessions/sess-1/evidences', () => {
        post();
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    renderPanel();
    await screen.findByText('Sin evidencias');

    await user.upload(
      screen.getByLabelText('Archivo'),
      makeFile('setup.exe', 'application/x-msdownload'),
    );
    await user.type(screen.getByLabelText('Descripción'), 'Instalador');
    await user.click(screen.getByRole('button', { name: 'Subir evidencia' }));

    expect(
      await screen.findByText('Solo se permiten archivos JPG, PNG o PDF.'),
    ).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('rejects a file over 10 MB before sending it', async () => {
    const user = userEvent.setup();
    mockList([]);
    const post = vi.fn();
    server.use(
      http.post('*/sessions/sess-1/evidences', () => {
        post();
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    renderPanel();
    await screen.findByText('Sin evidencias');

    await user.upload(
      screen.getByLabelText('Archivo'),
      makeFile('grande.jpg', 'image/jpeg', 10 * 1024 * 1024 + 1),
    );
    await user.type(screen.getByLabelText('Descripción'), 'Muy grande');
    await user.click(screen.getByRole('button', { name: 'Subir evidencia' }));

    expect(await screen.findByText('El archivo no puede pasar de 10 MB.')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('requires a description', async () => {
    const user = userEvent.setup();
    mockList([]);
    renderPanel();
    await screen.findByText('Sin evidencias');

    await user.upload(screen.getByLabelText('Archivo'), makeFile('foto.jpg', 'image/jpeg'));
    await user.click(screen.getByRole('button', { name: 'Subir evidencia' }));

    expect(await screen.findByText('La descripción es obligatoria.')).toBeInTheDocument();
  });

  it('sends a single upload on a double click and disables the button while pending', async () => {
    const user = userEvent.setup();
    mockList([]);
    const gate = createGate();
    let posts = 0;
    server.use(
      http.post('*/sessions/sess-1/evidences', async () => {
        posts += 1;
        await gate.promise;
        return HttpResponse.json(makeSessionEvidence(), { status: 201 });
      }),
    );
    renderPanel();
    await screen.findByText('Sin evidencias');

    await user.upload(screen.getByLabelText('Archivo'), makeFile('foto.jpg', 'image/jpeg'));
    await user.type(screen.getByLabelText('Descripción'), 'Foto');
    await user.dblClick(screen.getByRole('button', { name: 'Subir evidencia' }));

    const pending = await screen.findByRole('button', { name: 'Subiendo…' });
    expect(pending).toBeDisabled();
    gate.release();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Subir evidencia' })).toBeEnabled(),
    );
    expect(posts).toBe(1);
  });

  it('shows a link evidence with its domain and no size', async () => {
    mockList([
      makeSessionEvidence({
        id: 'evi-link',
        kind: 'LINK',
        description: 'Grabación de la reunión',
        url: 'https://meet.example.test/grabacion',
        fileName: null,
        mimeType: null,
        sizeBytes: null,
        sha256: null,
      }),
    ]);
    renderPanel();

    const open = await screen.findByRole('link', {
      name: 'Abrir meet.example.test en una pestaña nueva',
    });
    expect(open).toHaveAttribute('href', 'https://meet.example.test/grabacion');
    expect(screen.getByText(/^Enlace · /)).toBeInTheDocument();
  });

  it('adds a link and shows it in the gallery', async () => {
    const user = userEvent.setup();
    const added = makeSessionEvidence({
      id: 'evi-link',
      kind: 'LINK',
      description: 'Grabación de la reunión',
      url: 'https://meet.example.test/grabacion',
      fileName: null,
      mimeType: null,
      sizeBytes: null,
      sha256: null,
    });
    let items: ReturnType<typeof makeSessionEvidence>[] = [];
    let received: unknown = null;
    server.use(
      http.get('*/sessions/sess-1/evidences', () => HttpResponse.json({ items })),
      http.post('*/sessions/sess-1/evidences/links', async ({ request }) => {
        received = await request.json();
        items = [added];
        return HttpResponse.json(added, { status: 201 });
      }),
    );
    renderPanel();
    await screen.findByText('Sin evidencias');

    await user.type(screen.getByLabelText('Enlace'), 'https://meet.example.test/grabacion');
    await user.type(screen.getByLabelText('Descripción del enlace'), 'Grabación de la reunión');
    await user.click(screen.getByRole('button', { name: 'Agregar enlace' }));

    expect(await screen.findByText('Grabación de la reunión')).toBeInTheDocument();
    expect(await screen.findByText('El enlace se registró correctamente.')).toBeInTheDocument();
    expect(received).toEqual({
      url: 'https://meet.example.test/grabacion',
      description: 'Grabación de la reunión',
    });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Agregar enlace' })).toBeEnabled(),
    );
  });

  it('rejects a link that is not http or https before sending it', async () => {
    const user = userEvent.setup();
    mockList([]);
    const post = vi.fn();
    server.use(
      http.post('*/sessions/sess-1/evidences/links', () => {
        post();
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    renderPanel();
    await screen.findByText('Sin evidencias');

    await user.type(screen.getByLabelText('Enlace'), 'ftp://example.test/archivo');
    await user.type(screen.getByLabelText('Descripción del enlace'), 'Archivo');
    await user.click(screen.getByRole('button', { name: 'Agregar enlace' }));

    expect(
      await screen.findByText('El enlace debe empezar con http:// o https://.'),
    ).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('requires a link and its description', async () => {
    const user = userEvent.setup();
    mockList([]);
    renderPanel();
    await screen.findByText('Sin evidencias');

    await user.click(screen.getByRole('button', { name: 'Agregar enlace' }));

    expect(await screen.findByText('El enlace es obligatorio.')).toBeInTheDocument();
    expect(screen.getAllByText('La descripción es obligatoria.')).toHaveLength(1);
  });

  it('sends a single link request on a double click', async () => {
    const user = userEvent.setup();
    mockList([]);
    const gate = createGate();
    let posts = 0;
    server.use(
      http.post('*/sessions/sess-1/evidences/links', async () => {
        posts += 1;
        await gate.promise;
        return HttpResponse.json(
          makeSessionEvidence({
            kind: 'LINK',
            fileName: null,
            mimeType: null,
            sizeBytes: null,
            sha256: null,
          }),
          { status: 201 },
        );
      }),
    );
    renderPanel();
    await screen.findByText('Sin evidencias');

    await user.type(screen.getByLabelText('Enlace'), 'https://meet.example.test/a');
    await user.type(screen.getByLabelText('Descripción del enlace'), 'Reunión');
    await user.dblClick(screen.getByRole('button', { name: 'Agregar enlace' }));

    expect(await screen.findByRole('button', { name: 'Guardando…' })).toBeDisabled();
    gate.release();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Agregar enlace' })).toBeEnabled(),
    );
    expect(posts).toBe(1);
  });

  it('deletes an evidence after confirmation', async () => {
    const user = userEvent.setup();
    let items = [makeSessionEvidence()];
    server.use(
      http.get('*/sessions/sess-1/evidences', () => HttpResponse.json({ items })),
      http.delete('*/evidences/evi-1', () => {
        items = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Eliminar evidencia grupo.jpg' }));
    const dialog = await screen.findByRole('dialog', { name: 'Eliminar evidencia' });
    await user.click(within(dialog).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByText('Sin evidencias')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Eliminar evidencia' })).not.toBeInTheDocument(),
    );
  });

  it('shows the server message and refreshes the list when deleting a frozen evidence returns 409', async () => {
    const user = userEvent.setup();
    let getCount = 0;
    const gate = createGate();
    server.use(
      http.get('*/sessions/sess-1/evidences', () => {
        getCount += 1;
        const frozen = getCount > 1;
        return HttpResponse.json({ items: [makeSessionEvidence({ frozen })] });
      }),
      http.delete('*/evidences/evi-1', async () => {
        await gate.promise;
        return HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'La evidencia forma parte de un acta en revisión o firmada',
            },
          },
          { status: 409 },
        );
      }),
    );
    renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Eliminar evidencia grupo.jpg' }));
    const dialog = await screen.findByRole('dialog', { name: 'Eliminar evidencia' });
    await user.click(within(dialog).getByRole('button', { name: 'Eliminar' }));

    gate.release();

    expect(
      await within(dialog).findByText('La evidencia forma parte de un acta en revisión o firmada'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Eliminar' })).toBeEnabled(),
    );
    expect(await screen.findByText('En acta')).toBeInTheDocument();
  });

  it('explains which evidences stay editable', async () => {
    mockList([]);
    renderPanel();

    expect(await screen.findByText(SESSION_EVIDENCE_FREEZE_NOTICE)).toBeInTheDocument();
  });

  it('marks only frozen evidences as in minutes', async () => {
    mockList([
      makeSessionEvidence({
        id: 'evi-img',
        kind: 'PHOTO',
        description: 'Foto en acta',
        fileName: 'foto.jpg',
        frozen: true,
      }),
      makeSessionEvidence({
        id: 'evi-pdf',
        kind: 'PDF',
        description: 'Documento PDF adjunto',
        fileName: 'documento.pdf',
        mimeType: 'application/pdf',
        frozen: false,
      }),
      makeSessionEvidence({
        id: 'evi-link',
        kind: 'LINK',
        description: 'Grabación de sesión',
        fileName: null,
        mimeType: null,
        sizeBytes: null,
        url: 'https://meet.example.test/grabacion',
        frozen: false,
      }),
    ]);
    renderPanel();

    expect(await screen.findByText('Foto en acta')).toBeInTheDocument();
    expect(screen.getAllByText('En acta')).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: 'Eliminar evidencia Documento PDF adjunto' }),
    ).toBeEnabled();
    expect(
      screen.getByRole('button', { name: 'Eliminar evidencia Grabación de sesión' }),
    ).toBeEnabled();
  });
});
