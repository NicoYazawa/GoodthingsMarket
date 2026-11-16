import { useTranslation } from 'react-i18next';
import type { OrderHistoryPublic, OrderStatus } from '@gm/shared';
import { formatDateTime } from '../../lib/format.js';

const STEP_KEYS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'orders.stepPlaced',
  PAID: 'orders.stepPaid',
  SHIPPED: 'orders.stepShipped',
  COMPLETED: 'orders.stepDone',
  CANCELLED: 'orders.stepCancelled',
  REFUNDING: 'orders.stepPlaced',
  REFUNDED: 'orders.stepPlaced',
};

export function OrderTimeline({ history }: { history: OrderHistoryPublic[] }) {
  const { t, i18n } = useTranslation();
  return (
    <ol className="space-y-3">
      {history.map((entry) => (
        <li key={entry.id} className="flex gap-3 text-sm">
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand" aria-hidden />
          <div>
            <p className="font-medium text-ink">{t(STEP_KEYS[entry.toStatus])}</p>
            <p className="text-xs text-ink-3">{formatDateTime(entry.createdAt, i18n.language)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
