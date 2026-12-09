import { Link } from '@tanstack/react-router';
import { ClipboardList, UserCheck, UserPlus, Users, UserX } from 'lucide-react';
import type { CourseOfferingDto, CourseOfferingListResponse } from '@sigoa/shared';
import { Can } from '@/components/common/can';
import { Button } from '@/components/ui/button';

const NUMBER_FORMAT = new Intl.NumberFormat('es-PE');

export interface CourseOfferingsTableProps {
  readonly data: CourseOfferingListResponse;
  readonly semesterCode?: string;
  readonly onPageChange: (page: number) => void;
  readonly onAssignTeacher: (offering: CourseOfferingDto) => void;
}

export function CourseOfferingsTable({
  data,
  semesterCode,
  onPageChange,
  onAssignTeacher,
}: CourseOfferingsTableProps) {
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <section
      aria-labelledby="course-offerings-table-heading"
      className="space-y-4 rounded-lg border border-border bg-card p-6 text-card-foreground"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="space-y-1">
          <h2 id="course-offerings-table-heading" className="text-lg font-semibold text-foreground">
            {semesterCode ? `Cursos abiertos · ${semesterCode}` : 'Cursos abiertos'}
          </h2>
          <p className="text-sm text-muted-foreground">
            {`${NUMBER_FORMAT.format(data.total)} curso(s) abiertos en este semestre, ordenados por código y grupo.`}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">
                Curso
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Ciclo
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Grupo
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Docente asignado
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Acción
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.items.map((offering) => (
              <tr key={offering.id}>
                <td className="py-3 pr-4">
                  <div className="font-medium text-foreground">{offering.course.name}</div>
                  <div className="font-mono text-xs text-muted-foreground">
                    {offering.course.code}
                  </div>
                </td>
                <td className="py-3 pr-4 text-foreground">
                  {`Ciclo ${NUMBER_FORMAT.format(offering.course.cycle)}`}
                </td>
                <td className="py-3 pr-4 font-mono font-medium text-foreground">
                  {offering.group}
                </td>
                <td className="py-3 pr-4">
                  {offering.teacher ? (
                    <span className="inline-flex items-center gap-1.5 text-foreground">
                      <UserCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                      {offering.teacher.fullName}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <UserX className="h-4 w-4" aria-hidden="true" />
                      Sin docente asignado
                    </span>
                  )}
                </td>
                <td className="py-3 text-right">
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button asChild type="button" variant="outline" size="sm">
                      <Link
                        to="/cursos-semestre/$offeringId/matricula"
                        params={{ offeringId: offering.id }}
                      >
                        <Users className="mr-2 h-4 w-4" aria-hidden="true" />
                        Ver matriculados
                      </Link>
                    </Button>
                    <Can permission="instrumento.ver" scope="OWN">
                      <Button asChild type="button" variant="outline" size="sm">
                        <Link
                          to="/cursos-semestre/$offeringId/instrumentos"
                          params={{ offeringId: offering.id }}
                        >
                          <ClipboardList className="mr-2 h-4 w-4" aria-hidden="true" />
                          Instrumentos
                        </Link>
                      </Button>
                    </Can>
                    <Can permission="academico.editar">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onAssignTeacher(offering)}
                      >
                        <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                        {offering.teacher ? 'Cambiar docente' : 'Asignar docente'}
                      </Button>
                    </Can>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border pt-4 text-sm text-muted-foreground">
          <span>
            {`Página ${NUMBER_FORMAT.format(data.page)} de ${NUMBER_FORMAT.format(totalPages)}`}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page <= 1}
              onClick={() => onPageChange(data.page - 1)}
            >
              Anterior
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page >= totalPages}
              onClick={() => onPageChange(data.page + 1)}
            >
              Siguiente
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
