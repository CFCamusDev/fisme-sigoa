import type { CourseListResponse } from '@sigoa/shared';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/date';

const NUMBER_FORMAT = new Intl.NumberFormat('es-PE');

export interface CoursesTableProps {
  readonly data: CourseListResponse;
  readonly onPageChange: (page: number) => void;
}

export function CoursesTable({ data, onPageChange }: CoursesTableProps) {
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <section
      aria-labelledby="courses-table-heading"
      className="space-y-4 rounded-lg border border-border bg-card p-6 text-card-foreground"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="space-y-1">
          <h2 id="courses-table-heading" className="text-lg font-semibold text-foreground">
            Cursos del plan
          </h2>
          <p className="text-sm text-muted-foreground">
            {`${NUMBER_FORMAT.format(data.total)} curso(s) registrados, ordenados por ciclo y código.`}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">
                Ciclo
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Código
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Nombre
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Créditos
              </th>
              <th scope="col" className="py-2 font-medium">
                Registrado
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.items.map((course) => (
              <tr key={course.id}>
                <td className="py-3 pr-4 font-medium text-foreground">
                  {`Ciclo ${NUMBER_FORMAT.format(course.cycle)}`}
                </td>
                <td className="py-3 pr-4 font-mono text-foreground">{course.code}</td>
                <td className="py-3 pr-4 text-foreground">{course.name}</td>
                <td className="py-3 pr-4 text-foreground">
                  {NUMBER_FORMAT.format(course.credits)}
                </td>
                <td className="py-3 text-muted-foreground">{formatDate(course.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border pt-4">
          <p className="text-sm text-muted-foreground">{`Página ${data.page} de ${totalPages}`}</p>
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
