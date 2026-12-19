'use client';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errText } from '@/lib/api';
import { useOrder, useProfile } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Banner, Empty, Input, Page, Spinner } from '@/components/ui';
import { OfflineBanner, cx } from '@/components/customer/kit';
import { useCourierName } from '@/components/customer/orderHooks';

interface Msg { id: number; sender_id: string; body: string; created_at: string }

export default function Chat() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { session } = useProfile('customer');
  const { order } = useOrder(id);
  const name = useCourierName(order?.courier_id, order?.id);
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [text, setText] = useState(''); const [sending, setSending] = useState(false); const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const me = session?.user.id;
  const open = !!order && !['DELIVERED', 'CANCELED', 'FAILED', 'DRAFT'].includes(order.status);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('messages').select('id,sender_id,body,created_at').eq('order_id', id).order('created_at');
    if (error) setErr(error.message); else setMsgs((data ?? []) as Msg[]);
  }, [id]);
  useEffect(() => {
    load();
    const ch = supabase.channel(`chat:${id}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `order_id=eq.${id}` }, () => load()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, load]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs?.length]);

  const send = async () => {
    const body = text.trim(); if (!body || !me) return;
    setSending(true); setErr(null);
    const { error } = await supabase.from('messages').insert({ order_id: id, sender_id: me, body });
    setSending(false);
    if (error) setErr(errText(error, locale)); else { setText(''); load(); }
  };

  return (
    <Page title={`${t('c.chatWith')} ${name ?? t('c.yourCourier')}`} back={`/c/order/${id}`}
      footer={open ? (
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2">
          <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder={t('c.typeMessage')} />
          <button disabled={sending || !text.trim()} className="min-h-12 shrink-0 rounded-2xl bg-brand-800 px-5 text-sm font-bold text-white disabled:bg-slate-300">{t('send')}</button>
        </form>
      ) : undefined}>
      <OfflineBanner />
      {!msgs && !err && <Spinner label={t('loading')} />}
      {err && <Banner tone="red">{err}</Banner>}
      {order && !open && <Banner tone="gray">{t('c.chatClosed')}</Banner>}
      {msgs && msgs.length === 0 && <Empty icon="💬" title={t('c.noMessages')} body={t('c.noMessagesBody')} />}
      <div className="space-y-2">
        {msgs?.map((m) => (
          <div key={m.id} className={cx('flex', m.sender_id === me ? 'justify-end' : 'justify-start')}>
            <div className={cx('max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm', m.sender_id === me ? 'bg-brand-800 text-white' : 'border border-line bg-white')}>{m.body}
              <div className={cx('mt-0.5 text-[11px]', m.sender_id === me ? 'text-brand-200' : 'text-slate-400')}>{new Date(m.created_at).toLocaleTimeString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}</div></div>
          </div>
        ))}
      </div>
      <div ref={end} />
    </Page>
  );
}
