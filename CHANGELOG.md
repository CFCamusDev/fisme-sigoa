# Registro de cambios

Todos los cambios relevantes de FISME-SIGOA se documentan aquí.
Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versionado semántico.

## [1.0.0] - Mejora y reportes

Primer release de producción: planes de mejora (acciones, plan con aprobación, seguimiento, informe, evaluación de impacto y Anexo 4), dashboard general, consulta y verificación de integridad de la auditoría, backups, tour guiado por rol con primeros pasos y ayuda contextual, y las correcciones de las pruebas en staging.
Incluye 13 historias de usuario y el cierre de release (`REL-100`).

### EP-00 Habilitadoras técnicas

- HU-094 Puerta local selectiva y sin sobrecosto del script.

### EP-12 M12 Plan de mejora

- HU-064 Registrar acción de mejora.
- HU-065 Gestionar el plan de mejora.
- HU-066 Avanzar acciones y registrar seguimiento.
- HU-067 Registrar informe y evaluación de impacto.
- HU-068 Exportar el plan de mejora (Anexo 4).

### EP-13 M13 Reportes y transversal

- HU-069 Ver dashboard general.
- HU-071 Consultar y verificar la auditoría.
- HU-072 Gestionar backups.
- HU-073 Tour guiado de bienvenida.
- HU-095 Tour guiado por rol, primeros pasos y ayuda contextual.
- HU-096 Correcciones de v1.0.0 y de las pruebas en staging.

## [0.4.0] - Medición

Cuarto release: gestión académica (planes de estudio, cursos, cursos del semestre con docentes, estudiantes y matrícula), medición directa de AG (matriz de alineamiento del Anexo 8, Plan Assessment del Anexo 7, instrumentos de evaluación, indicadores, aprobación, registro y revisión de la medición por estudiante, y generación del Anexo 11 del curso) y resultados por AG (cálculo, comparación con la meta con acción sugerida e histórico).
Incluye 15 historias de usuario y el cierre de release (`REL-040`).

### EP-09 M09 Académico

- HU-049 Gestionar planes de estudio.
- HU-050 Gestionar cursos del plan.
- HU-051 Asignar cursos del semestre a docentes.
- HU-052 Gestionar estudiantes y matrícula.

### EP-10 M10 Medición directa

- HU-053 Gestionar la matriz de alineamiento (Anexo 8).
- HU-054 Gestionar el Plan Assessment (Anexo 7).
- HU-055 Construir instrumento de evaluación.
- HU-056 Definir indicadores y mapear criterios.
- HU-057 Aprobar u observar instrumento.
- HU-058 Registrar medición por estudiante.
- HU-059 Enviar y revisar la medición.
- HU-060 Generar el Anexo 11 del curso.

### EP-11 M11 Resultados de AG

- HU-061 Calcular resultado por AG.
- HU-062 Comparar con la meta y sugerir acción.
- HU-063 Consultar histórico de resultados.

## [0.3.0] - Encuestas y actas

Tercer release: construcción, publicación y cierre de encuestas desde plantilla, invitaciones con token, enlace y QR de la sesión, respuesta sin cuenta o como institución, avance de participación, resultados, evidencias de la sesión, convocatoria por correo, y el ciclo completo del acta (generación, edición, revisión, firma, corrección y descarga en PDF con evidencia fotográfica congelada).
Incluye 22 historias de usuario y el cierre de release (`REL-030`).

### EP-00 Habilitadoras técnicas

- HU-088 Pruebas rápidas en local y en el CI.
- HU-089 DoD y plantillas de PR con la certificación en el CI.
- HU-090 Repetición dirigida y puerta local sin duplicados.

### EP-05 M05 Constituyentes y Comité de Calidad

- HU-024 Ver ficha e historial del constituyente.

### EP-07 M07 Sesiones y encuestas

- HU-034 Construir encuesta desde plantilla.
- HU-035 Publicar y cerrar encuesta.
- HU-036 Enviar invitaciones con token.
- HU-037 Generar enlace y QR de la sesión.
- HU-038 Responder encuesta sin cuenta.
- HU-039 Ver avance de participación.
- HU-040 Calcular resultados de la encuesta.
- HU-041 Registrar evidencias de la sesión.
- HU-083 Convocar a la sesión por correo.
- HU-091 Responder por enlace de sesión como institución.
- HU-092 Sesión en solo lectura, estados visibles y aviso del comité.

### EP-08 M08 Actas y resoluciones

- HU-042 Generar acta de la sesión.
- HU-043 Editar acta en Borrador.
- HU-044 Enviar acta a revisión.
- HU-045 Firmar acta con PDF.
- HU-046 Corregir acta firmada.
- HU-047 Descargar acta en PDF.
- HU-093 Evidencia fotográfica y firmas congeladas en el PDF del acta.

## [0.2.0] - Catálogo y constituyentes

Segundo release: gestión de versiones de catálogo de OE y AG, plantillas oficiales, registro maestro y listas de constituyentes (Anexo 3), Comité de Calidad, ejecuciones de proceso y cronograma (Anexo 1), resoluciones, sesiones con constituyentes y generación de anexos en PDF.
Incluye 29 historias de usuario y el cierre de release (`REL-020`).

### EP-00 Habilitadoras técnicas

- HU-080 Optimización de pruebas y CI.
- HU-081 Correcciones de las pruebas en staging y reinicio de datos.
- HU-082 Mejoras de interfaz: navegación, pestañas y paneles.
- HU-084 Seguridad del repositorio público.
- HU-085 Pruebas y verificación solo de lo afectado.
- HU-086 Reglas precisas del motor de pruebas afectadas.
- HU-087 Integración afectada sin ampliaciones falsas.

### EP-03 M03 Catálogo de OE y AG

- HU-013 Crear versión de catálogo.
- HU-014 Editar OE y AG de una versión.
- HU-015 Enviar versión a validación.
- HU-016 Activar versión al aprobar resolución.
- HU-017 Consultar historial de catálogos.

### EP-04 M04 Plantillas

- HU-018 Gestionar plantillas oficiales.
- HU-019 Previsualizar plantilla.
- HU-020 Generar columnas desde el catálogo.

### EP-05 M05 Constituyentes y Comité de Calidad

- HU-021 Gestionar el registro maestro de constituyentes.
- HU-022 Gestionar listas del Anexo 3.
- HU-023 Importar constituyentes desde Excel.
- HU-025 Gestionar el Comité de Calidad por periodo.
- HU-026 Exportar Anexo 3 en PDF.

### EP-06 M06 Procesos y cronograma

- HU-027 Crear ejecución de proceso.
- HU-028 Gestionar el cronograma (Anexo 1).
- HU-029 Avanzar estados de la ejecución.
- HU-030 Cerrar o anular ejecución.
- HU-031 Ver el tablero de la ejecución.

### EP-07 M07 Sesiones y encuestas

- HU-032 Registrar sesión con constituyentes.
- HU-033 Registrar asistentes.

### EP-08 M08 Actas y resoluciones

- HU-048 Registrar y aprobar resoluciones.

### EP-13 M13 Reportes y transversal

- HU-070 Generar anexos en PDF.

## [0.1.0] - Base

Primer release: base técnica, seguridad, parámetros y despliegue automatizado.
Incluye 18 historias de usuario.

### EP-00 Habilitadoras técnicas

- HU-074 Monorepo, Docker y CI.
- HU-075 Base de auditoría transversal (tabla append-only).
- HU-076 Adaptadores de correo y archivos.
- HU-077 Sistema de diseño institucional y verificación de tokens.
- HU-078 Pruebas rápidas y verificación en paralelo.
- HU-079 Despliegue desde cero automatizado (migraciones, semilla y primer administrador).

### EP-01 M01 Seguridad

- HU-001 Iniciar sesión.
- HU-002 Mantener y cerrar sesión.
- HU-003 Gestionar usuarios.
- HU-004 Activar cuenta y crear contraseña.
- HU-005 Recuperar contraseña.
- HU-006 Gestionar roles.
- HU-007 Asignar roles y permisos a un usuario.
- HU-008 Autorizar operaciones por permiso.

### EP-02 M02 Parámetros y catálogos base

- HU-009 Configurar el programa.
- HU-010 Gestionar semestres.
- HU-011 Gestionar parámetros con vigencia.
- HU-012 Gestionar escalas de respuesta.

### Herramientas

- La verificación local previa al push acepta ramas `release/X.Y.Z` y `hotfix/X.Y.Z` y el pie `Refs: T-REL-nnn-nn`.
