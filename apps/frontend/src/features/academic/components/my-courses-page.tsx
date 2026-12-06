import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/common';
import { useMyCourses } from '../hooks';
import { getCourseOfferingErrorMessage } from '../lib/course-offering-error-message';
import { MyCoursesTable } from './my-courses-table';

const PAGE_SIZE = 20;

export function MyCoursesPage() {
  const [page, setPage] = useState(1);
  const myCoursesQuery = useMyCourses({ page, pageSize: PAGE_SIZE });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mis cursos"
        description="Consulta los cursos del semestre en los que eres docente responsable."
      />

      {myCoursesQuery.isPending ? (
        <LoadingState message="Cargando tus cursos..." />
      ) : myCoursesQuery.isError ? (
        <ErrorState
          title="No se pudieron cargar tus cursos"
          message={getCourseOfferingErrorMessage(myCoursesQuery.error)}
          onRetry={() => {
            void myCoursesQuery.refetch();
          }}
        />
      ) : myCoursesQuery.data.items.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" aria-hidden="true" />}
          title="Aún no tienes cursos asignados"
          description="Cuando te asignen un curso en el semestre aparecerá aquí."
        />
      ) : (
        <MyCoursesTable data={myCoursesQuery.data} onPageChange={setPage} />
      )}
    </div>
  );
}
