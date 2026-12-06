import type { CourseImportRowDto } from '@sigoa/shared';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

export interface CourseImportPreviewTableProps {
  readonly rows: readonly CourseImportRowDto[];
}

export function CourseImportPreviewTable({ rows }: CourseImportPreviewTableProps) {
  if (rows.length === 0) {
    return (
      <p className="rounded-md border border-border bg-card p-4 text-sm text-muted-foreground">
        No hay filas que coincidan con el filtro seleccionado.
      </p>
    );
  }

  return (
    <div className="max-h-72 overflow-auto rounded-md border border-border bg-card text-card-foreground">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="sticky top-0 bg-card">
          <tr className="border-b border-border text-muted-foreground">
            <th scope="col" className="px-3 py-2 font-medium">
              Fila
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Estado
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Ciclo
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Código
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Nombre
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Créditos
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Observaciones
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => {
            const isValid = row.status === 'VALID';
            return (
              <tr
                key={row.rowNumber}
                className={isValid ? undefined : 'border-l-2 border-l-destructive'}
              >
                <td className="px-3 py-2 text-muted-foreground">{row.rowNumber}</td>
                <td className="px-3 py-2">
                  {isValid ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-success">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Válida</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-medium text-destructive">
                      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Con error</span>
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-foreground">{row.cycle ?? '—'}</td>
                <td className="px-3 py-2 font-mono text-foreground">{row.code ?? '—'}</td>
                <td className="px-3 py-2 text-foreground">{row.name ?? '—'}</td>
                <td className="px-3 py-2 text-foreground">{row.credits ?? '—'}</td>
                <td className="px-3 py-2 text-sm text-destructive">
                  {row.errors.length > 0 ? row.errors.join(' ') : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
