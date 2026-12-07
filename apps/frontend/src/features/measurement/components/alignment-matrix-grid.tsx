import { memo, useCallback, useMemo, useRef, useState } from 'react';
import type { AlignmentMatrixViewDto } from '@sigoa/shared';

export interface AlignmentMatrixGridProps {
  readonly view: AlignmentMatrixViewDto;
  readonly editable: boolean;
  readonly pendingCells: ReadonlySet<string>;
  readonly onCellChange: (courseId: string, attributeId: string, mark: string | null) => void;
}

const numberFormatter = new Intl.NumberFormat('es-PE');

function cellKey(courseId: string, attributeId: string): string {
  return `${courseId}::${attributeId}`;
}

function nextMarkInScale(current: string | null, scale: readonly string[]): string | null {
  if (scale.length === 0) {
    return null;
  }
  if (current === null) {
    return scale[0] ?? null;
  }
  const index = scale.indexOf(current);
  if (index === -1) {
    return scale[0] ?? null;
  }
  if (index + 1 >= scale.length) {
    return null;
  }
  return scale[index + 1] ?? null;
}

interface AlignmentMatrixCellProps {
  readonly courseId: string;
  readonly courseCode: string;
  readonly courseName: string;
  readonly attributeId: string;
  readonly attributeCode: string;
  readonly mark: string | null;
  readonly markScale: readonly string[];
  readonly editable: boolean;
  readonly pending: boolean;
  readonly isTabStop: boolean;
  readonly rowIndex: number;
  readonly colIndex: number;
  readonly registerRef: (key: string, element: HTMLButtonElement | null) => void;
  readonly onFocusCell: (row: number, col: number) => void;
  readonly onNavigate: (row: number, col: number, key: string) => void;
  readonly onCellChange: (courseId: string, attributeId: string, mark: string | null) => void;
}

const AlignmentMatrixCell = memo(function AlignmentMatrixCell({
  courseId,
  courseCode,
  courseName,
  attributeId,
  attributeCode,
  mark,
  markScale,
  editable,
  pending,
  isTabStop,
  rowIndex,
  colIndex,
  registerRef,
  onFocusCell,
  onNavigate,
  onCellChange,
}: AlignmentMatrixCellProps) {
  const key = cellKey(courseId, attributeId);
  const ariaLabel = `Curso ${courseCode} ${courseName}, ${attributeCode}: ${
    mark ? `marcado «${mark}»` : 'sin marcar'
  }`;

  if (!editable) {
    return (
      <td className="border border-border bg-card p-0 text-center align-middle">
        <div
          aria-label={ariaLabel}
          className="flex size-10 w-full items-center justify-center text-sm font-semibold text-brand-700"
        >
          {mark ?? ''}
        </div>
      </td>
    );
  }

  return (
    <td role="gridcell" className="border border-border bg-card p-0 text-center align-middle">
      <button
        ref={(element) => registerRef(key, element)}
        type="button"
        tabIndex={isTabStop ? 0 : -1}
        disabled={pending}
        aria-busy={pending}
        aria-label={ariaLabel}
        onFocus={() => onFocusCell(rowIndex, colIndex)}
        onClick={() => onCellChange(courseId, attributeId, nextMarkInScale(mark, markScale))}
        onKeyDown={(event) => {
          if (
            event.key === 'ArrowRight' ||
            event.key === 'ArrowLeft' ||
            event.key === 'ArrowUp' ||
            event.key === 'ArrowDown'
          ) {
            event.preventDefault();
            onNavigate(rowIndex, colIndex, event.key);
            return;
          }
          if (event.key === 'Delete' || event.key === 'Backspace') {
            event.preventDefault();
            if (mark !== null) {
              onCellChange(courseId, attributeId, null);
            }
          }
        }}
        className="flex size-10 w-full items-center justify-center bg-card text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait disabled:opacity-60"
      >
        {mark ?? ''}
      </button>
    </td>
  );
});

export function AlignmentMatrixGrid({
  view,
  editable,
  pendingCells,
  onCellChange,
}: AlignmentMatrixGridProps) {
  const [focusedCoord, setFocusedCoord] = useState<{ row: number; col: number }>({
    row: 0,
    col: 0,
  });
  const buttonRefs = useRef(new Map<string, HTMLButtonElement>());

  const markMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of view.marks) {
      map.set(cellKey(item.courseId, item.attributeId), item.mark);
    }
    return map;
  }, [view.marks]);

  const registerRef = useCallback((key: string, element: HTMLButtonElement | null) => {
    if (element) {
      buttonRefs.current.set(key, element);
    } else {
      buttonRefs.current.delete(key);
    }
  }, []);

  const handleFocusCell = useCallback((row: number, col: number) => {
    setFocusedCoord({ row, col });
  }, []);

  const handleNavigate = useCallback(
    (row: number, col: number, key: string) => {
      const maxRow = view.courses.length - 1;
      const maxCol = view.attributes.length - 1;
      if (maxRow < 0 || maxCol < 0) {
        return;
      }

      let nextRow = row;
      let nextCol = col;
      if (key === 'ArrowRight') nextCol = Math.min(maxCol, col + 1);
      if (key === 'ArrowLeft') nextCol = Math.max(0, col - 1);
      if (key === 'ArrowDown') nextRow = Math.min(maxRow, row + 1);
      if (key === 'ArrowUp') nextRow = Math.max(0, row - 1);

      setFocusedCoord({ row: nextRow, col: nextCol });
      const targetCourse = view.courses[nextRow];
      const targetAttr = view.attributes[nextCol];
      if (targetCourse && targetAttr) {
        buttonRefs.current.get(cellKey(targetCourse.id, targetAttr.id))?.focus();
      }
    },
    [view.attributes, view.courses],
  );

  const markScale = view.matrix?.markScale ?? ['X'];

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card text-card-foreground">
      <table
        role={editable ? 'grid' : undefined}
        className="w-full border-collapse text-left text-sm"
      >
        <caption className="sr-only">
          Matriz de alineamiento entre cursos del plan de estudios y atributos del graduado
        </caption>
        <thead>
          <tr className="bg-brand-100 text-brand-700">
            <th scope="col" className="border border-border px-3 py-2 font-semibold">
              Ciclo
            </th>
            <th scope="col" className="border border-border px-3 py-2 font-semibold">
              Código
            </th>
            <th scope="col" className="min-w-48 border border-border px-3 py-2 font-semibold">
              Asignatura
            </th>
            <th scope="col" className="border border-border px-3 py-2 text-right font-semibold">
              Créditos
            </th>
            {view.attributes.map((attribute) => (
              <th
                key={attribute.id}
                scope="col"
                title={attribute.name}
                className="min-w-10 border border-border px-2 py-2 text-center font-semibold"
              >
                {attribute.code}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.courses.map((course, rowIndex) => (
            <tr key={course.id}>
              <td className="border border-border px-3 py-2 text-muted-foreground">
                {numberFormatter.format(course.cycle)}
              </td>
              <td className="border border-border px-3 py-2 font-medium text-foreground">
                {course.code}
              </td>
              <td className="border border-border px-3 py-2 text-foreground">{course.name}</td>
              <td className="border border-border px-3 py-2 text-right text-muted-foreground">
                {numberFormatter.format(course.credits)}
              </td>
              {view.attributes.map((attribute, colIndex) => {
                const key = cellKey(course.id, attribute.id);
                const mark = markMap.get(key) ?? null;
                return (
                  <AlignmentMatrixCell
                    key={attribute.id}
                    courseId={course.id}
                    courseCode={course.code}
                    courseName={course.name}
                    attributeId={attribute.id}
                    attributeCode={attribute.code}
                    mark={mark}
                    markScale={markScale}
                    editable={editable}
                    pending={pendingCells.has(key)}
                    isTabStop={focusedCoord.row === rowIndex && focusedCoord.col === colIndex}
                    rowIndex={rowIndex}
                    colIndex={colIndex}
                    registerRef={registerRef}
                    onFocusCell={handleFocusCell}
                    onNavigate={handleNavigate}
                    onCellChange={onCellChange}
                  />
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
