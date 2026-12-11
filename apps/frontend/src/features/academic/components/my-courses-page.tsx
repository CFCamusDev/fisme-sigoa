import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/common';
import { useMyCourses } from '../hooks';
import { getCourseOfferingErrorMessage } from '../lib/course-offering-error-message';
import { MyCoursesTable } from './my-courses-table';
import { FlowTourButton, tourAnchor } from '@/features/onboarding';

const PAGE_SIZE = 20;

export function MyCoursesPage() {
  const [page, setPage] = useState(1);
  const myCoursesQuery = useMyCourses({ page, pageSize: PAGE_SIZE });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mis cursos"
        description="Consulta los cursos del semestre que tienes asignados."
        actions={<FlowTourButton screen="/mis-cursos" />}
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
          description="Esta sección es para docentes con cursos asignados. Los cursos los asigna el Administrador en Cursos del semestre."
        />
      ) : (
        <div {...tourAnchor('my-courses-list')}>
          <MyCoursesTable data={myCoursesQuery.data} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}
