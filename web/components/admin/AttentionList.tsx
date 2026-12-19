'use client';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { Empty } from '@/components/ui';
import type { Attn } from './live';

const ICON: Record<Attn['reason'], string> = { NO_ACCEPT: '⏳', NO_COURIERS: '🚫', NO_SHOW: '🚪', RECEIPT: '🧾', COURIER_SILENT: '📡' };
export function AttentionList({ items, names }: { items: Attn[]; names?: Record<string, string> }) {
  const { t } = useI18n();
  if (!items.length) return <Empty icon="✅" title={t('a.allClear')} />;
  return (
    <ul className="divide-y divide-line">
      {items.map((a, i) => (
        <li key={`${a.order.id}-${a.reason}-${i}`}>
          <Link href={`/admin/orders/${a.order.id}`} className="flex items-start gap-3 px-1 py-3 hover:bg-slate-50">
            <span className="text-lg">{ICON[a.reason]}</span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold">{t(`a.attn.${a.reason}`)} · <span className="font-mono">{a.order.code}</span></div>
              <div className="truncate text-xs text-muted">{names?.[a.order.customer_id] ?? ''} {a.order.pickup_label && `· ${a.order.pickup_label}`}</div>
            </div>
            <span className="whitespace-nowrap rounded-full bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700">{Math.floor(a.mins)}m</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
