import { CuentaDetailPage } from '@/components/cuentas/cuenta-detail';

export default async function CuentaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CuentaDetailPage id={id} />;
}
