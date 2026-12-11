import type { FlowRole, FlowTour, FlowTourStep, TourRequirement } from './types';

const need = (permission: string, scope: TourRequirement['scope'] = 'GLOBAL'): TourRequirement => ({
  permission,
  scope,
});

const nav = (
  id: string,
  roles: readonly FlowRole[],
  title: string,
  text: string,
  href: string,
  requires: TourRequirement,
): FlowTourStep => ({ id, roles, title, text, target: { kind: 'nav', href }, requires });

const center = (
  id: string,
  roles: readonly FlowRole[],
  title: string,
  text: string,
): FlowTourStep => ({ id, roles, title, text, target: { kind: 'center' } });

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
    nav(
      'open-course',
      ['ADMINISTRATOR'],
      'Abrir el curso y asignar al docente',
      'El Administrador abre cada curso del semestre y asigna a su docente responsable.',
      '/cursos-semestre',
      need('academico.ver'),
    ),
    nav(
      'create-instrument',
      ['TEACHER'],
      'Crear el instrumento',
      'El docente crea su rúbrica, lista de cotejo o guía de observación y la relaciona con los indicadores.',
      '/mis-cursos',
      TEACHER_INSTRUMENTS,
    ),
    nav(
      'approve-instrument',
      ['PRESIDENT'],
      'Aprobar u observar',
      'El Presidente aprueba el instrumento o lo observa con un comentario. Aprobado, queda bloqueado para el semestre.',
      '/instrumentos-por-aprobar',
      need('instrumento.aprobar'),
    ),
    nav(
      'register-measurement',
      ['TEACHER'],
      'Registrar y enviar la medición',
      'El docente registra los puntajes o «No evaluado» con su motivo y envía la medición a revisión.',
      '/mis-cursos',
      TEACHER_INSTRUMENTS,
    ),
    nav(
      'review-measurement',
      ['PRESIDENT'],
      'Revisar o devolver',
      'El Presidente revisa la medición o la devuelve. Al marcarla Revisada se calcula el Anexo 11.',
      '/mediciones-por-revisar',
      need('medicion.revisar'),
    ),
    nav(
      'see-results',
      ['EVERYONE'],
      'Ver los resultados por AG',
      'Con las mediciones revisadas se actualizan los Resultados por AG, que ve quien tiene acceso a ellos.',
      '/resultados',
      need('resultado.ver'),
    ),
  ],
};

/** F2 · Acción de mejora y plan anual. */
const IMPROVEMENT: FlowTour = {
  id: 'F2',
  title: 'Acción de mejora y plan anual',
  screens: ['/resultados', '/planes-mejora'],
  steps: [
    nav(
      'unmet-goal',
      ['EVERYONE'],
      'Un AG no cumple la meta',
      'Cuando el logro de un AG queda bajo la meta vigente, aparece una alerta en Resultados por AG.',
      '/resultados',
      need('resultado.ver'),
    ),
    nav(
      'create-action',
      ['MEMBER', 'PRESIDENT'],
      'Crear la acción y el plan del año',
      'Se registra la acción de mejora, que necesita un Comité vigente, y se crea el plan del año.',
      '/planes-mejora',
      need('plan_mejora.ver'),
    ),
    nav(
      'send-plan',
      ['PRESIDENT'],
      'Registrar la resolución y enviar a aprobación',
      'El Presidente registra la resolución «Plan de mejora» en Resoluciones y envía el plan a aprobación.',
      '/resoluciones',
      need('resolucion.ver'),
    ),
    center(
      'approve-plan',
      ['PRESIDENT'],
      'Aprobar con el PDF firmado',
      'El Decano aprueba con una resolución firmada, fuera del sistema. Al subir el PDF, el plan y sus acciones pasan a Aprobado.',
    ),
    nav(
      'execute-action',
      ['TEACHER'],
      'Ejecutar, hacer seguimiento y presentar el informe',
      'El docente responsable inicia la acción, registra el seguimiento con evidencias y presenta el informe.',
      '/planes-mejora',
      need('plan_mejora.ver'),
    ),
    center(
      'evaluate-impact',
      ['PRESIDENT'],
      'Evaluar el impacto y cerrar',
      'El Presidente evalúa el impacto de la acción y cierra el plan cuando corresponde.',
    ),
  ],
};

/** F3 · Sesión, encuesta y acta. */
const SESSION: FlowTour = {
  id: 'F3',
  title: 'Sesión, encuesta y acta',
  screens: ['/sesiones'],
  steps: [
    nav(
      'create-session',
      ['MEMBER', 'PRESIDENT'],
      'Crear la sesión y su encuesta',
      'Se crea la sesión y la encuesta que responderán los constituyentes.',
      '/sesiones',
      need('sesion.ver'),
    ),
    center(
      'send-invitations',
      ['MEMBER', 'PRESIDENT'],
      'Enviar las invitaciones',
      'Los constituyentes externos responden por enlace, QR o token, sin necesidad de una cuenta.',
    ),
    center(
      'draft-minutes',
      ['MEMBER', 'PRESIDENT'],
      'Redactar el acta',
      'El acta nace en Borrador. Al enviarla a revisión se fijan los firmantes y las evidencias.',
    ),
    center(
      'sign-minutes',
      ['PRESIDENT'],
      'Firmar el acta',
      'El Presidente firma subiendo el PDF escaneado. Una vez Firmada, el acta ya no se modifica.',
    ),
  ],
};

/** F4 · Cómo leer los resultados. */
const READ_RESULTS: FlowTour = {
  id: 'F4',
  title: 'Cómo leer los resultados',
  screens: ['/resultados'],
  steps: [
    nav(
      'direct',
      ['EVERYONE'],
      'Logro directo',
      'Sale de las mediciones revisadas de los cursos que aportan al atributo.',
      '/resultados',
      need('resultado.ver'),
    ),
    center(
      'indirect',
      ['EVERYONE'],
      'Logro indirecto',
      'Sale de las encuestas que responden los constituyentes sobre el atributo.',
    ),
    center(
      'combined',
      ['EVERYONE'],
      'Logro combinado',
      'Combina el directo y el indirecto con los pesos vigentes del semestre; cada resultado guarda los valores usados.',
    ),
    center(
      'goal',
      ['EVERYONE'],
      'Comparación con la meta',
      'El logro se compara con la meta vigente: «Logrado» o «No logrado», siempre con ícono y texto.',
    ),
    center(
      'incomplete',
      ['EVERYONE'],
      'Medición incompleta y alertas',
      '«Medición incompleta» indica que falta la medición directa o la indirecta. Las alertas llevan a registrar una acción de mejora.',
    ),
  ],
};

/** F5 · Ejecución de un proceso. */
const EXECUTION: FlowTour = {
  id: 'F5',
  title: 'Ejecución de un proceso',
  screens: ['/ejecuciones'],
  steps: [
    nav(
      'create-execution',
      ['MEMBER', 'PRESIDENT'],
      'Crear la ejecución y su cronograma',
      'Cada proceso se ejecuta con su cronograma (Anexo 1) y sus actividades.',
      '/ejecuciones',
      need('ejecucion.ver'),
    ),
    nav(
      'sessions',
      ['MEMBER', 'PRESIDENT'],
      'Sesiones de la ejecución',
      'Una sesión puede cubrir varios procesos; se vincula desde la propia sesión.',
      '/sesiones',
      need('sesion.ver'),
    ),
    center(
      'consolidate',
      ['PRESIDENT'],
      'Consolidación y aprobación',
      'El Presidente avanza la ejecución: En ejecución, En consolidación y En aprobación.',
    ),
    center(
      'close',
      ['PRESIDENT'],
      'Cerrar o anular',
      'Al cerrar la ejecución todo queda congelado. Una ejecución anulada conserva el motivo.',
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
