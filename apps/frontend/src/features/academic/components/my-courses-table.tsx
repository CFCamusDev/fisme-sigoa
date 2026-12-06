import type { MyCoursesResponse } from '@sigoa/shared';
import { Button } from '@/components/ui/button';

const NUMBER_FORMAT = new Intl.NumberFormat('es-PE');

export interface MyCoursesTableProps {
  readonly data: MyCoursesResponse;
  readonly onPageChange: (page: number) => void;
}

export function MyCoursesTable({ data, onPageChange }: MyCoursesTableProps) {
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <section
      aria-labelledby="my-courses-table-heading"
      className="space-y-4 rounded-lg border border-border bg-card p-6 text-card-foreground"
    >
      <div className="space-y-1">
        <h2 id="my-courses-table-heading" className="text-lg font-semibold text-foreground">
          Cursos asignados
        </h2>
        <p className="text-sm text-muted-foreground">
          {`${NUMBER_FORMAT.format(data.total)} curso(s) asignados, ordenados del semestre más reciente al más antiguo.`}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">
                Semestre
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Curso
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Ciclo
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Créditos
              </th>
              <th scope="col" className="py-2 font-medium">
                Grupo
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.items.map((item) => (
              <tr key={item.id}>
                <td className="py-3 pr-4 font-medium text-foreground">{item.semester.code}</td>
                <td className="py-3 pr-4">
                  <div className="font-medium text-foreground">{item.course.name}</div>
                  <div className="font-mono text-xs text-muted-foreground">{item.course.code}</div>
                </td>
                <td className="py-3 pr-4 text-foreground">
                  {`Ciclo ${NUMBER_FORMAT.format(item.course.cycle)}`}
                </td>
                <td className="py-3 pr-4 text-foreground">
                  {NUMBER_FORMAT.format(item.course.credits)}
                </td>
                <td className="py-3 font-mono font-medium text-foreground">{item.group}</td>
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
