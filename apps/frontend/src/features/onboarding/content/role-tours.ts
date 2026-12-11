import type { RoleTour, RoleTourStep, TourRequirement } from './types';

const view = (permission: string, scope: TourRequirement['scope'] = 'GLOBAL'): TourRequirement => ({
  permission,
  scope,
});

const welcome = (id: string, title: string, text: string): RoleTourStep => ({
  id,
  target: { kind: 'center' },
  title,
  text,
});

const nav = (
  id: string,
  href: string,
  title: string,
  text: string,
  requires: TourRequirement,
  extra: Partial<RoleTourStep> = {},
): RoleTourStep => ({ id, target: { kind: 'nav', href }, title, text, requires, ...extra });

const helpStep = (text: string): RoleTourStep => ({
  id: 'help-menu',
  target: { kind: 'region', name: 'help-menu' },
  title: 'Siempre puedes volver',
  text,
});

const ADMINISTRATOR: RoleTour = {
  profile: 'ADMINISTRATOR',
  steps: [
    welcome(
      'welcome',
      'Tu rol: dejar todo listo',
      'Preparas el sistema para que el Comité y los docentes trabajen. El orden: primero el semestre y los parámetros, luego usuarios, plan de estudios y cursos con su docente. Antes necesitas el programa configurado. No firmas actas ni apruebas instrumentos.',
    ),
    nav(
      'semesters',
      '/configuracion/semestres',
      'Registra el semestre',
      'Solo tú registras semestres. Sin semestre no se abren cursos ni se mide. Antes necesitas el programa configurado en Programa.',
      view('parametro.ver'),
    ),
    nav(
      'parameters',
      '/configuracion/parametros',
      'Parámetros con vigencia',
      'Aquí están las metas, umbrales y pesos que usan los cálculos; cada resultado guarda los valores con que se calculó. Las escalas de respuesta están en Escalas. Cámbialos solo con acuerdo del Comité.',
      view('parametro.ver'),
    ),
    nav(
      'users',
      '/usuarios',
      'Usuarios y roles',
      'Crea las cuentas del Comité y de los docentes y asígnales un rol; cada persona activa su cuenta por correo. Los constituyentes externos y los estudiantes no necesitan cuenta.',
      view('usuario.ver'),
    ),
    nav(
      'study-plans',
      '/planes-estudio',
      'Plan de estudios vigente',
      'Registra el plan o importa sus cursos desde Excel. Lo necesitas antes de abrir cursos del semestre.',
      view('academico.ver'),
    ),
    nav(
      'offerings',
      '/cursos-semestre',
      'Abre los cursos del semestre',
      'Abre cada curso, asigna su docente responsable e importa la matrícula. Después, el docente crea su instrumento de evaluación.',
      view('academico.ver'),
      { needs: ['SEMESTER_CURRENT', 'STUDY_PLAN_CURRENT'] },
    ),
    nav(
      'backups',
      '/backups',
      'Respaldos y auditoría',
      'Genera y descarga respaldos. En Auditoría consultas quién hizo qué y verificas que el registro no fue alterado.',
      view('backup.descargar'),
    ),
    helpStep(
      'En Ayuda tienes «¿Qué debo hacer ahora?», el glosario y este recorrido. Tu lista de primeros pasos está en el Panel.',
    ),
  ],
};

const PRESIDENT: RoleTour = {
  profile: 'PRESIDENT',
  steps: [
    welcome(
      'welcome',
      'Tu rol: conducir los procesos',
      'Conduces los procesos de OE y AG. El orden: Comité vigente y catálogo aprobado, la ejecución del año, y luego aprobar instrumentos y revisar mediciones. Antes necesitas el semestre, los parámetros y los cursos con docente que deja listos el Administrador. Tu firma y tu aprobación cierran cada etapa.',
    ),
    nav(
      'committee',
      '/comite-calidad',
      'Comité de Calidad vigente',
      'Registra el Comité y sus miembros. Sin Comité vigente no se firman actas ni se registran acciones de mejora.',
      view('comite.ver'),
    ),
    nav(
      'executions',
      '/ejecuciones',
      'Ejecuciones y cronograma',
      'Crea la ejecución de cada proceso con su cronograma (Anexo 1) y avánzala: Planificado, En ejecución, En consolidación, En aprobación y Cerrado. Al cerrarla, todo queda congelado.',
      view('ejecucion.ver'),
      { needs: ['COMMITTEE_CURRENT', 'CATALOG_CURRENT'] },
    ),
    nav(
      'sessions',
      '/sesiones',
      'Sesiones y actas',
      'El Miembro prepara la sesión, la encuesta y el acta. Tú firmas el acta subiendo el PDF escaneado; una vez Firmada no se modifica.',
      view('sesion.ver'),
    ),
    nav(
      'instruments',
      '/instrumentos-por-aprobar',
      'Aprueba los instrumentos',
      'Revisa la rúbrica, lista de cotejo o guía de cada docente. Apruébala u obsérvala con un comentario. Aprobada, queda bloqueada para el semestre.',
      view('instrumento.aprobar'),
    ),
    nav(
      'measurements',
      '/mediciones-por-revisar',
      'Revisa las mediciones',
      'Revisa o devuelve lo que envían los docentes. Al marcar una medición como Revisada se calcula el Anexo 11 y se actualizan los Resultados por AG.',
      view('medicion.revisar'),
    ),
    nav(
      'improvement',
      '/planes-mejora',
      'Del resultado a la mejora',
      'Si un AG no cumple la meta se registran acciones de mejora. Tú creas el plan del año, registras su resolución, lo envías a aprobación y evalúas el impacto.',
      view('plan_mejora.ver'),
      { needs: ['COMMITTEE_CURRENT'] },
    ),
    helpStep(
      'En Ayuda, «¿Qué debo hacer ahora?» te muestra lo pendiente, como instrumentos por aprobar y mediciones por revisar. También tienes el glosario.',
    ),
  ],
};

const MEMBER: RoleTour = {
  profile: 'MEMBER',
  steps: [
    welcome(
      'welcome',
      'Tu rol: preparar',
      'Preparas lo que el Presidente firma. El orden: constituyentes y su lista (Anexo 3), la sesión con su encuesta, el acta en borrador y las acciones de mejora. Antes necesitas un Comité vigente y una ejecución del año. El Presidente firma, cierra, registra resoluciones y aprueba instrumentos.',
    ),
    nav(
      'stakeholders',
      '/constituyentes',
      'Constituyentes',
      'Registra o importa graduados, empleadores, consultivo, docentes y estudiantes. Con ellos armas las listas del Anexo 3 en Listas Anexo 3.',
      view('constituyente.ver'),
    ),
    nav(
      'executions',
      '/ejecuciones',
      'Ejecución y cronograma',
      'Puedes crear la ejecución de un proceso y editar su cronograma. El Presidente la avanza y la cierra.',
      view('ejecucion.ver'),
    ),
    nav(
      'sessions',
      '/sesiones',
      'Sesión, encuesta y acta',
      'Crea la sesión y su encuesta; los externos responden por enlace o QR, sin cuenta. Luego redacta el acta y envíala a revisión: se fijan firmantes y evidencias.',
      view('sesion.ver'),
    ),
    nav(
      'results',
      '/resultados',
      'Resultados por AG',
      'Revisa qué AG no cumplen la meta. «Medición incompleta» indica que falta la medición indirecta.',
      view('resultado.ver'),
    ),
    nav(
      'improvement',
      '/planes-mejora',
      'Acciones de mejora',
      'Desde la alerta de un AG registra la acción de mejora. Puedes agrupar las acciones del año y proponer el plan; la resolución del Decano la registra el Presidente del Comité.',
      view('plan_mejora.ver'),
      { needs: ['COMMITTEE_CURRENT'] },
    ),
    helpStep('En Ayuda tienes «¿Qué debo hacer ahora?», el glosario y este recorrido.'),
  ],
};

const READER: RoleTour = {
  profile: 'READER',
  steps: [
    welcome(
      'welcome',
      'Tu rol: seguir el avance',
      'Consultas cómo avanzan los procesos y los resultados del programa: primero el Panel y luego Resultados por AG. Antes necesitas que el Comité haya revisado mediciones del semestre. No registras ni apruebas nada en el sistema.',
    ),
    nav(
      'dashboard',
      '/dashboard',
      'Panel de seguimiento',
      'Ves las ejecuciones por estado, las actividades vencidas o próximas y la participación en las encuestas.',
      view('reporte.ver', 'OWN'),
    ),
    nav(
      'results',
      '/resultados',
      'Logro de cada AG',
      'Compara el logro de cada AG con la meta vigente. «No cumple la meta» abre una acción de mejora del Comité.',
      view('resultado.ver'),
    ),
    nav(
      'improvement',
      '/planes-mejora',
      'Planes de mejora',
      'Sigue el estado del plan del año y de cada acción, con sus evidencias e informes.',
      view('plan_mejora.ver'),
    ),
    nav(
      'annexes',
      '/anexos',
      'Documentos',
      'Descarga los anexos oficiales en PDF. Si tienes una duda sobre un término, usa el glosario en Ayuda.',
      view('documento.descargar'),
    ),
    helpStep(
      'En Ayuda tienes «¿Qué debo hacer ahora?», el glosario y este recorrido. Tu lista de primeros pasos está en el Panel.',
    ),
  ],
};

const TEACHER: RoleTour = {
  profile: 'TEACHER',
  steps: [
    welcome(
      'welcome',
      'Tu rol: medir en tus cursos',
      'Mides cuánto logran tus estudiantes en los atributos del graduado de tus cursos. El orden: tu curso, tu instrumento, su aprobación y tu medición. Antes necesitas que el Administrador te asigne un curso. Solo ves tus cursos y tus acciones.',
    ),
    nav(
      'my-courses',
      '/mis-cursos',
      'Mis cursos',
      'Aquí aparecen los cursos que el Administrador te asignó en el semestre. Si no ves ninguno, pídele que te asigne.',
      view('instrumento.editar', 'OWN'),
    ),
    welcome(
      'how-it-works',
      'Cómo se mide tu curso',
      '1. Crea tu instrumento (rúbrica, lista de cotejo o guía) y relaciónalo con los indicadores. 2. Envíalo; lo aprueba el Presidente. 3. Registra los puntajes o «No evaluado» con el motivo. 4. Envíalo a revisión; si te lo devuelven, corrige y vuelve a enviar.',
    ),
    nav(
      'dashboard',
      '/dashboard',
      'Tu avance',
      'En el Dashboard, «Mis mediciones por estado» muestra tus mediciones como En ejecución (la etapa de registro de puntajes), Enviada y Revisada. Si el Presidente te devuelve una, vuelve a En ejecución para que la corrijas y la envíes de nuevo.',
      view('reporte.ver', 'OWN'),
    ),
    nav(
      'improvement',
      '/planes-mejora',
      'Acciones a tu cargo',
      'Si una acción de mejora está a tu cargo: inicia su ejecución, registra el seguimiento con evidencias y presenta el informe. El Presidente evalúa el resultado.',
      view('plan_mejora.ver'),
    ),
    nav(
      'catalog',
      '/catalogo/versiones',
      'Objetivos y atributos',
      'Consulta los OE y AG vigentes y sus indicadores.',
      view('catalogo.ver'),
    ),
    helpStep('En Ayuda tienes «¿Qué debo hacer ahora?», el glosario y este recorrido.'),
  ],
};

export const ROLE_TOURS: Readonly<Record<RoleTour['profile'], RoleTour>> = {
  ADMINISTRATOR,
  PRESIDENT,
  MEMBER,
  READER,
  TEACHER,
};
