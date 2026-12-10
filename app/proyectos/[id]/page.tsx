import { ProjectDetailPage } from '@/components/projects/project-detail';

export default async function Proyecto({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectDetailPage id={id} />;
}
