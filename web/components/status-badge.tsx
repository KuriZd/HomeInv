import type { InventoryStatus } from '@/lib/types';

const LABELS: Record<InventoryStatus, string> = {
  available: 'Disponible',
  out_of_stock: 'Agotado',
  broken: 'Roto',
  expired: 'Caducado',
  discarded: 'Descartado',
};

interface StatusBadgeProps {
  status: InventoryStatus;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  return <span className={`badge-${status}`}>{LABELS[status]}</span>;
}
