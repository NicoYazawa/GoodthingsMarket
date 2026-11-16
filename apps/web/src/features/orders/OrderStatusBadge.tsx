import { useTranslation } from 'react-i18next';
import { ORDER_STATUSES, type OrderStatus } from '@gm/shared';
import { Badge } from '../../components/ui/Badge.js';

const TONES: Record<OrderStatus, 'amber' | 'blue' | 'green' | 'gray'> = {
  PENDING_PAYMENT: 'amber',
  PAID: 'blue',
  SHIPPED: 'blue',
  COMPLETED: 'green',
  CANCELLED: 'gray',
  REFUNDING: 'gray',
  REFUNDED: 'gray',
};

const LABEL_KEYS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'orders.statusPendingPayment',
  PAID: 'orders.statusPaid',
  SHIPPED: 'orders.statusShipped',
  COMPLETED: 'orders.statusCompleted',
  CANCELLED: 'orders.statusCancelled',
  REFUNDING: 'orders.statusRefunding',
  REFUNDED: 'orders.statusRefunded',
};

// 编译期兜底：ORDER_STATUSES 增删时提醒补映射
void ORDER_STATUSES;

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { t } = useTranslation();
  return <Badge tone={TONES[status]}>{t(LABEL_KEYS[status])}</Badge>;
}
