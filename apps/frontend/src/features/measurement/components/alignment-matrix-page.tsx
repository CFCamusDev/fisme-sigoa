import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/common/page-header';
import { Button } from '@/components/ui/button';

export interface AlignmentMatrixPageProps {
  readonly studyPlanId: string;
}

export function AlignmentMatrixPage({ studyPlanId }: AlignmentMatrixPageProps) {
  return (
    <div className="space-y-6" data-study-plan-id={studyPlanId}>
      <PageHeader
        title="Matriz de alineamiento (Anexo 8)"
        description="Relación entre los cursos del plan de estudios y los atributos del graduado."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/planes-estudio">
              <ArrowLeft className="mr-2 size-4" aria-hidden="true" />
              Volver a planes
            </Link>
          </Button>
        }
      />
    </div>
  );
}
