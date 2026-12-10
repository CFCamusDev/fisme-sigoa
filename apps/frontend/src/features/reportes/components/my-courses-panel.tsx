import { useId } from 'react';
import type { DashboardResponseDto } from '@sigoa/shared';
import { StatusCountPanel } from './status-count-panel';

export interface MyCoursesPanelProps {
  readonly courses: NonNullable<DashboardResponseDto['myCourses']>;
  readonly semesterCode: string | null;
}

/** Resumen del docente: sus cursos del semestre y el estado de sus mediciones (CA3). */
export function MyCoursesPanel({ courses, semesterCode }: MyCoursesPanelProps) {
  const headingId = useId();

  return (
    <div className="space-y-4">
      <section
        aria-labelledby={headingId}
        className="space-y-1 rounded-lg border border-border bg-card p-4 text-card-foreground"
      >
        <h2 id={headingId} className="text-lg font-semibold">
          Mis cursos
        </h2>
        <p className="text-body">
          {courses.offeringCount === 0
            ? 'No tienes cursos asignados en este semestre.'
            : `Tienes ${courses.offeringCount} ${courses.offeringCount === 1 ? 'curso asignado' : 'cursos asignados'}${semesterCode ? ` en el semestre ${semesterCode}` : ''}.`}
        </p>
      </section>
      <StatusCountPanel
        title="Mis mediciones por estado"
        description="Estado de las mediciones de tus cursos."
        items={courses.measurementsByStatus}
      />
    </div>
  );
}
