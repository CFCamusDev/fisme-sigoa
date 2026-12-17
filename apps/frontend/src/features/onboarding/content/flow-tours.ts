import type { PageAnchorId } from './page-anchors';
import type { FlowRole, FlowStepStatus, FlowTour, FlowTourStep, TourRequirement } from './types';

const need = (permission: string, scope: TourRequirement['scope'] = 'GLOBAL'): TourRequirement => ({
  permission,
  scope,
});

/** Introducción centrada: qué recorre el flujo, quién interviene y en qué orden. */
const intro = (id: string, title: string, text: string): FlowTourStep => ({
  id,
  roles: ['EVERYONE'],
  title,
  text,
  kind: 'intro',
});

/** Cierre centrado del recorrido. */
const closing = (id: string, title: string, text: string): FlowTourStep => ({
  id,
  roles: ['EVERYONE'],
  title,
  text,
  kind: 'closing',
});

interface ScreenStepOptions {
  readonly anchor?: PageAnchorId;
  readonly requires?: TourRequirement;
  readonly status?: FlowStepStatus;
  readonly opensNext?: true;
  readonly preview?: FlowTourStep['preview'];
  readonly container?: FlowTourStep['container'];
  readonly emptyText?: string;
}

/** Paso hecho en una pantalla por unos roles: resalta su lugar o el enlace del menú (D13). */
const onScreen = (
  id: string,
  roles: readonly FlowRole[],
  title: string,
  text: string,
  screen: string,
  options: ScreenStepOptions = {},
): FlowTourStep => ({ id, roles, title, text, kind: 'step', screen, ...options });

const TEACHER_INSTRUMENTS = need('instrumento.editar', 'OWN');

/** F1 · Cómo se mide un curso. */
const MEASURE_COURSE: FlowTour = {
  id: 'F1',
  title: 'Cómo se mide un curso',
  screens: [
    '/mis-cursos',
    '/cursos-semestre',
    '/instrumentos-por-aprobar',
    '/mediciones-por-revisar',
    '/cursos-semestre/$offeringId/instrumentos',
    '/cursos-semestre/$offeringId/medicion/$instrumentId',
  ],
  screenRequires: {
    '/cursos-semestre/$offeringId/instrumentos': TEACHER_INSTRUMENTS,
    '/cursos-semestre/$offeringId/medicion/$instrumentId': TEACHER_INSTRUMENTS,
  },
  steps: [
    intro(
      'intro',
      'Cómo se mide un curso',
      'Intervienen tres personas, en este orden: el Administrador abre el curso y asigna al docente; el Docente crea su instrumento y registra la medición; el Presidente del Comité aprueba y revisa. Los resultados por AG se actualizan solo con mediciones revisadas.',
    ),
    onScreen(
      'open-course',
      ['ADMINISTRATOR'],
      'Abrir el curso y asignar al docente',
      'El Administrador abre cada curso del plan en el semestre y asigna a su docente responsable.',
      '/cursos-semestre',
      { anchor: 'offerings-list', requires: need('academico.ver') },
    ),
    onScreen(
      'my-courses',
      ['TEACHER'],
      'Entrar a tu curso',
      'En «Mis cursos» están los cursos que tienes asignados. Pulsa el botón «Instrumentos» de la fila del curso que vas a medir. Púlsalo y el recorrido continúa en la pantalla siguiente.',
      '/mis-cursos',
      {
        anchor: 'my-courses-instruments-button',
        opensNext: true,
        requires: TEACHER_INSTRUMENTS,
        status: {
          key: 'MY_OFFERING',
          done: 'Ya tienes un curso asignado.',
          pending: 'Aún no tienes un curso asignado.',
        },
      },
    ),
    onScreen(
      'create-instrument',
      ['TEACHER'],
      'Crear el instrumento',
      'En los instrumentos del curso, el docente crea su rúbrica, lista de cotejo o guía de observación, la relaciona con los indicadores y la envía a aprobación.',
      '/cursos-semestre/$offeringId/instrumentos',
      {
        anchor: 'instrument-actions',
        status: {
          key: 'MY_INSTRUMENT_SENT',
          done: 'Ya enviaste un instrumento a aprobación.',
          pending: 'Aún no has enviado un instrumento a aprobación.',
        },
      },
    ),
    onScreen(
      'approve-instrument',
      ['PRESIDENT'],
      'Aprobar u observar',
      'El Presidente aprueba el instrumento o lo observa con un comentario. Aprobado, queda bloqueado para el semestre.',
      '/instrumentos-por-aprobar',
      {
        anchor: 'instruments-pending-list',
        requires: need('instrumento.aprobar'),
        status: {
          key: 'INSTRUMENTS_PENDING',
          done: 'No hay instrumentos esperando tu aprobación.',
          pending: 'Hay instrumentos esperando tu aprobación.',
        },
      },
    ),
    onScreen(
      'open-measurement',
      ['TEACHER'],
      'Abrir el registro de medición',
      'Con el instrumento aprobado, pulsa «Registrar medición» en la fila del instrumento, en los instrumentos del curso. Púlsalo y el recorrido continúa en la pantalla siguiente.',
      '/cursos-semestre/$offeringId/instrumentos',
      {
        anchor: 'instrument-measure-link',
        container: 'instruments-table',
        preview: { id: 'row-actions-instruments', item: 'measure' },
        emptyText:
          'Con el instrumento aprobado, pulsa «Registrar medición» en la fila del instrumento. Aún no hay un instrumento aprobado: cuando lo haya, aquí aparecerá «Registrar medición».',
        opensNext: true,
        status: {
          key: 'MY_INSTRUMENT_SENT',
          done: 'Ya enviaste un instrumento a aprobación.',
          pending: 'Aún no has enviado un instrumento a aprobación.',
        },
      },
    ),
    onScreen(
      'register-measurement',
      ['TEACHER'],
      'Registrar y enviar la medición',
      'Con el instrumento aprobado, el docente registra los puntajes o «No evaluado» con su motivo y envía la medición a revisión.',
      '/cursos-semestre/$offeringId/medicion/$instrumentId',
      {
        anchor: 'measurement-actions',
        status: {
          key: 'MY_MEASUREMENT_SENT',
          done: 'Ya enviaste una medición a revisión.',
          pending: 'Aún no has enviado una medición a revisión.',
        },
      },
    ),
    onScreen(
      'review-measurement',
      ['PRESIDENT'],
      'Revisar o devolver',
      'El Presidente revisa la medición o la devuelve. Al marcarla Revisada se calcula el Anexo 11.',
      '/mediciones-por-revisar',
      {
        anchor: 'measurements-pending-list',
        requires: need('medicion.revisar'),
        status: {
          key: 'MEASUREMENTS_PENDING',
          done: 'No hay mediciones esperando tu revisión.',
          pending: 'Hay mediciones esperando tu revisión.',
        },
      },
    ),
    closing(
      'see-results',
      'Ver los resultados por AG',
      'Con las mediciones revisadas se actualizan los Resultados por AG, que ve quien tiene acceso a ellos.',
    ),
  ],
};

/** F2 · Acción de mejora y plan anual. */
const IMPROVEMENT: FlowTour = {
  id: 'F2',
  title: 'Acción de mejora y plan anual',
  screens: ['/resultados', '/planes-mejora', '/resoluciones'],
  steps: [
    intro(
      'intro',
      'Acción de mejora y plan anual',
      'Cuando un AG no cumple la meta, el Comité registra una acción de mejora. Las acciones del año se agrupan en un plan que el Presidente envía a aprobación con la resolución del Decano; luego el docente ejecuta su acción y el Presidente evalúa el impacto.',
    ),
    onScreen(
      'unmet-goal',
      ['EVERYONE'],
      'Un AG no cumple la meta',
      'Cuando el logro de un AG queda bajo la meta vigente, aparece una alerta en Resultados por AG.',
      '/resultados',
      {
        anchor: 'results-unmet-alert',
        requires: need('resultado.ver'),
        status: {
          key: 'UNMET_WITHOUT_ACTION',
          done: 'No hay AG bajo la meta sin acción de mejora.',
          pending: 'Hay AG bajo la meta sin acción de mejora.',
        },
      },
    ),
    onScreen(
      'create-action',
      ['MEMBER', 'PRESIDENT'],
      'Crear la acción y el plan del año',
      'Desde la alerta se registra la acción de mejora, que necesita un Comité vigente. En Plan de mejora se crea el plan del año que agrupa las acciones.',
      '/planes-mejora',
      {
        anchor: 'plans-actions',
        requires: need('plan_mejora.ver'),
        status: {
          key: 'IMPROVEMENT_PLAN_THIS_YEAR',
          done: 'Ya hay un plan de mejora del año.',
          pending: 'Aún no hay un plan de mejora del año.',
        },
      },
    ),
    onScreen(
      'send-plan',
      ['PRESIDENT'],
      'Registrar la resolución y enviar a aprobación',
      'El Presidente registra la resolución «Plan de mejora» en Resoluciones y, en el plan, la vincula para enviarlo a aprobación del Decano.',
      '/resoluciones',
      { anchor: 'resolutions-actions', requires: need('resolucion.ver') },
    ),
    onScreen(
      'approve-plan',
      ['PRESIDENT'],
      'Aprobar con el PDF firmado',
      'El Decano aprueba con una resolución firmada, fuera del sistema. Al subir el PDF, el plan y sus acciones pasan a Aprobado.',
      '/resoluciones',
      { anchor: 'resolutions-list', requires: need('resolucion.ver') },
    ),
    onScreen(
      'execute-action',
      ['TEACHER'],
      'Ejecutar, hacer seguimiento y presentar el informe',
      'El docente responsable inicia la acción, registra el seguimiento con evidencias y presenta el informe.',
      '/planes-mejora',
      {
        anchor: 'plans-list',
        requires: need('plan_mejora.ver'),
        status: {
          key: 'MY_ACTIONS_PENDING',
          done: 'No tienes acciones de mejora pendientes.',
          pending: 'Tienes acciones de mejora pendientes.',
        },
      },
    ),
    closing(
      'evaluate-impact',
      'Evaluar el impacto y cerrar',
      'El Presidente evalúa el impacto de cada acción y, cuando todas están evaluadas, usa «Cerrar plan» en el detalle del plan.',
    ),
  ],
};

/** F3 · Sesión, encuesta y acta. */
const SESSION: FlowTour = {
  id: 'F3',
  title: 'Sesión, encuesta y acta',
  screens: ['/sesiones'],
  steps: [
    intro(
      'intro',
      'Sesión, encuesta y acta',
      'El Miembro o el Presidente del Comité crea la sesión con su encuesta y envía las invitaciones. Después se redacta el acta y el Presidente la firma. Todo se hace desde Sesiones.',
    ),
    onScreen(
      'create-session',
      ['MEMBER', 'PRESIDENT'],
      'Crear la sesión y su encuesta',
      'Se crea la sesión de una ejecución y la encuesta que responderán los constituyentes.',
      '/sesiones',
      {
        anchor: 'sessions-actions',
        requires: need('sesion.ver'),
        status: {
          key: 'SESSION_WITH_SURVEY',
          done: 'Ya hay una sesión con encuesta.',
          pending: 'Aún no hay una sesión con encuesta.',
        },
      },
    ),
    onScreen(
      'send-invitations',
      ['MEMBER', 'PRESIDENT'],
      'Enviar las invitaciones',
      'En Sesiones, el botón «Encuestas» de la fila de cada sesión lleva a sus invitaciones. Los constituyentes externos responden por enlace, QR o token, sin necesidad de una cuenta.',
      '/sesiones',
      {
        anchor: 'sessions-survey-button',
        container: 'sessions-list',
        preview: { id: 'row-actions-sessions', item: 'survey' },
        emptyText:
          'En Sesiones, el botón «Encuestas» de la fila de cada sesión lleva a sus invitaciones. Aquí aparecerá ese botón cuando haya una sesión.',
      },
    ),
    onScreen(
      'draft-minutes',
      ['MEMBER', 'PRESIDENT'],
      'Redactar el acta',
      'En Sesiones, el botón «Acta» de la fila de la sesión abre el acta, que nace en Borrador. Al enviarla a revisión se fijan los firmantes y las evidencias.',
      '/sesiones',
      {
        anchor: 'sessions-minutes-button',
        container: 'sessions-list',
        preview: { id: 'row-actions-sessions', item: 'minutes' },
        emptyText:
          'En Sesiones, el botón «Acta» de la fila de la sesión abre el acta, que nace en Borrador. Aquí aparecerá ese botón cuando haya una sesión.',
        status: {
          key: 'MINUTES_IN_REVIEW_OR_SIGNED',
          done: 'Ya hay un acta en revisión o firmada.',
          pending: 'Aún no hay un acta en revisión o firmada.',
        },
      },
    ),
    onScreen(
      'sign-minutes',
      ['PRESIDENT'],
      'Firmar el acta',
      'En Sesiones, el botón «Acta» de la fila abre el acta: el Presidente firma subiendo el PDF escaneado. Una vez Firmada, el acta ya no se modifica.',
      '/sesiones',
      {
        anchor: 'sessions-minutes-button',
        container: 'sessions-list',
        preview: { id: 'row-actions-sessions', item: 'minutes' },
        emptyText:
          'En Sesiones, el botón «Acta» de la fila abre el acta: el Presidente firma subiendo el PDF escaneado. Aquí aparecerá ese botón cuando haya una sesión.',
      },
    ),
  ],
};

/** F4 · Cómo leer los resultados. */
const READ_RESULTS: FlowTour = {
  id: 'F4',
  title: 'Cómo leer los resultados',
  screens: ['/resultados'],
  steps: [
    intro(
      'intro',
      'Cómo leer los resultados',
      'Cada Atributo del Graduado muestra su logro directo, indirecto y combinado frente a la meta vigente. Se calcula por semestre con las mediciones revisadas y las encuestas respondidas.',
    ),
    onScreen(
      'direct',
      ['EVERYONE'],
      'Logro directo',
      'En Resultados por AG, la columna «Logro directo» sale de las mediciones revisadas de los cursos que aportan al atributo; aparecerá cuando haya mediciones revisadas.',
      '/resultados',
      {
        anchor: 'results-direct-column',
        container: 'results-list',
        preview: { id: 'columns-results', item: 'direct' },
        emptyText:
          'En Resultados por AG, la columna «Logro directo» sale de las mediciones revisadas de los cursos que aportan al atributo. Aquí aparecerá esa columna cuando haya mediciones revisadas.',
        requires: need('resultado.ver'),
        status: {
          key: 'RESULTS_AVAILABLE',
          done: 'Ya hay resultados del semestre.',
          pending: 'Aún no hay resultados del semestre.',
        },
      },
    ),
    onScreen(
      'indirect',
      ['EVERYONE'],
      'Logro indirecto',
      'En Resultados por AG, la columna «Logro indirecto» sale de las encuestas que responden los constituyentes sobre el atributo.',
      '/resultados',
      {
        anchor: 'results-indirect-column',
        container: 'results-list',
        preview: { id: 'columns-results', item: 'indirect' },
        emptyText:
          'En Resultados por AG, la columna «Logro indirecto» sale de las encuestas que responden los constituyentes sobre el atributo. Aquí aparecerá esa columna cuando haya resultados.',
      },
    ),
    onScreen(
      'combined',
      ['EVERYONE'],
      'Logro combinado',
      'En Resultados por AG, la columna «Logro combinado» une el directo y el indirecto con los pesos vigentes del semestre; cada resultado guarda los valores usados.',
      '/resultados',
      {
        anchor: 'results-combined-column',
        container: 'results-list',
        preview: { id: 'columns-results', item: 'combined' },
        emptyText:
          'En Resultados por AG, la columna «Logro combinado» une el directo y el indirecto con los pesos vigentes del semestre. Aquí aparecerá esa columna cuando haya resultados.',
      },
    ),
    onScreen(
      'goal',
      ['EVERYONE'],
      'Comparación con la meta',
      'En Resultados por AG, la columna «Meta» es la meta vigente; el logro se compara con ella: «Logrado» o «No logrado», siempre con ícono y texto.',
      '/resultados',
      {
        anchor: 'results-goal-column',
        container: 'results-list',
        preview: { id: 'columns-results', item: 'goal' },
        emptyText:
          'En Resultados por AG, la columna «Meta» es la meta vigente; el logro se compara con ella. Aquí aparecerá esa columna cuando haya resultados.',
      },
    ),
    closing(
      'incomplete',
      'Medición incompleta y alertas',
      '«Medición incompleta» indica que falta la medición directa o la indirecta. Las alertas llevan a registrar una acción de mejora.',
    ),
  ],
};

/** F5 · Ejecución de un proceso. */
const EXECUTION: FlowTour = {
  id: 'F5',
  title: 'Ejecución de un proceso',
  screens: ['/ejecuciones', '/sesiones'],
  steps: [
    intro(
      'intro',
      'Ejecución de un proceso',
      'Cada proceso se ejecuta con su cronograma. El Miembro o el Presidente crea la ejecución y sus sesiones; el Presidente la avanza hasta cerrarla. Al cerrar, todo queda congelado.',
    ),
    onScreen(
      'create-execution',
      ['MEMBER', 'PRESIDENT'],
      'Crear la ejecución y su cronograma',
      'Cada proceso se ejecuta con su cronograma (Anexo 1) y sus actividades.',
      '/ejecuciones',
      {
        anchor: 'executions-actions',
        requires: need('ejecucion.ver'),
        status: {
          key: 'EXECUTION_THIS_YEAR',
          done: 'Ya hay una ejecución del año.',
          pending: 'Aún no hay una ejecución del año.',
        },
      },
    ),
    onScreen(
      'sessions',
      ['MEMBER', 'PRESIDENT'],
      'Sesiones de la ejecución',
      'Una sesión puede cubrir varios procesos; se vincula desde la propia sesión.',
      '/sesiones',
      { anchor: 'sessions-actions', requires: need('sesion.ver') },
    ),
    onScreen(
      'consolidate',
      ['PRESIDENT'],
      'Consolidación y aprobación',
      'El Presidente avanza la ejecución: En ejecución, En consolidación y En aprobación.',
      '/ejecuciones',
      {
        anchor: 'executions-list',
        requires: need('ejecucion.ver'),
        preview: { id: 'row-actions-executions' },
        emptyText:
          'En Ejecuciones, el Presidente avanza la ejecución: En ejecución, En consolidación y En aprobación. Aquí aparecerá la lista de ejecuciones cuando exista una.',
      },
    ),
    onScreen(
      'close',
      ['PRESIDENT'],
      'Cerrar o anular',
      'En Ejecuciones, el botón «Ver tablero» de la fila abre la ejecución para cerrarla o anularla. Al cerrarla todo queda congelado; una ejecución anulada conserva el motivo.',
      '/ejecuciones',
      {
        anchor: 'executions-open-button',
        container: 'executions-list',
        requires: need('ejecucion.ver'),
        preview: { id: 'row-actions-executions', item: 'board' },
        emptyText:
          'En Ejecuciones, el botón «Ver tablero» de la fila abre la ejecución para cerrarla o anularla. Aquí aparecerá ese botón cuando haya una ejecución.',
      },
    ),
  ],
};

export const FLOW_TOURS: readonly FlowTour[] = [
  MEASURE_COURSE,
  IMPROVEMENT,
  SESSION,
  READ_RESULTS,
  EXECUTION,
];
