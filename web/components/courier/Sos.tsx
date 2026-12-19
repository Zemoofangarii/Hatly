'use client';
import { useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Banner, Sheet, Button } from '@/components/ui';
import { vibrate } from './util';

/** SOS: hold for 2 seconds. Files an issue with the live location; admins see it in the alerts panel. */
export default function Sos({ orderId, userId, pos }: { orderId: string; userId: string; pos: { lat: number; lng: number } | null }) {
  const { t } = useI18n();
  const [hold, setHold] = useState(false); const [done, setDone] = useState<'ok' | 'fail' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fire = async () => {
    vibrate([300, 100, 300]); setHold(false);
    const where = pos ? `${pos.lat.toFixed(6)},${pos.lng.toFixed(6)}` : 'unknown';
    const { error } = await supabase.from('issues').insert({ order_id: orderId, reporter_id: userId, type: 'other', details: `SOS ${where}` });
    setDone(error ? 'fail' : 'ok');
  };
  const start = () => { setHold(true); timer.current = setTimeout(fire, 2000); };
  const stop = () => { setHold(false); if (timer.current) clearTimeout(timer.current); };
  return (
    <>
      <button onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
        className="relative min-h-12 w-full select-none overflow-hidden rounded-2xl border border-red-200 bg-red-50 text-sm font-bold text-danger">
        <span className={`absolute inset-y-0 start-0 bg-red-200 transition-all ease-linear ${hold ? 'w-full duration-[2000ms]' : 'w-0 duration-150'}`} />
        <span className="relative">🆘 {t('d.sosHold')}</span>
      </button>
      <Sheet open={!!done} onClose={() => setDone(null)} title={done === 'ok' ? t('d.sosSent') : t('d.sosFailed')}>
        <Banner tone={done === 'ok' ? 'green' : 'red'}>{done === 'ok' ? t('d.sosSentBody') : t('d.sosFailedBody')}</Banner>
        <div className="mt-3"><Button onClick={() => setDone(null)}>{t('close')}</Button></div>
      </Sheet>
    </>
  );
}
