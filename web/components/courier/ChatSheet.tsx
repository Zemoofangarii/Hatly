'use client';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Button, Empty, Sheet } from '@/components/ui';

interface Msg { id: number; sender_id: string; body: string; created_at: string }

/** In-app chat with the customer (messages table + Realtime). Phone numbers are never exposed to couriers. */
export default function ChatSheet({ open, onClose, orderId, userId }: { open: boolean; onClose: () => void; orderId: string; userId: string }) {
  const { t } = useI18n();
  const [list, setList] = useState<Msg[]>([]); const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const load = () => supabase.from('messages').select('*').eq('order_id', orderId).order('created_at').then(({ data }) => setList((data ?? []) as Msg[]));
    load();
    const ch = supabase.channel(`chat:${orderId}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `order_id=eq.${orderId}` }, load).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [open, orderId]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [list, open]);
  const send = async (body: string) => {
    if (!body.trim()) return; setBusy(true); setErr(false);
    const { error } = await supabase.from('messages').insert({ order_id: orderId, sender_id: userId, body: body.trim() });
    setBusy(false); if (error) { setErr(true); return; }
    setText('');
  };
  const quick = [t('d.qrOutside'), t('d.qrWhichBuilding'), t('d.qrOnMyWay'), t('d.qrCanYouCome')];
  return (
    <Sheet open={open} onClose={onClose} title={`💬 ${t('d.chatTitle')}`}>
      <div className="mb-3 h-64 space-y-2 overflow-y-auto rounded-2xl bg-slate-50 p-3">
        {list.length === 0 && <Empty icon="💬" title={t('d.chatEmpty')} />}
        {list.map((m) => (
          <div key={m.id} className={`flex ${m.sender_id === userId ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.sender_id === userId ? 'bg-brand-800 text-white' : 'bg-white border border-line'}`}>{m.body}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="mb-3 flex flex-wrap gap-2">{quick.map((q) => <button key={q} disabled={busy} onClick={() => send(q)} className="min-h-9 rounded-full border border-line bg-white px-3 text-[13px] font-semibold">{q}</button>)}</div>
      {err && <div className="mb-2 text-[13px] font-medium text-danger">{t('d.sendFailed')}</div>}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder={t('message')} className="min-h-12 flex-1 rounded-2xl border border-line px-4 text-[15px] outline-none focus:border-brand-500" />
        <Button type="submit" loading={busy} className="!w-24" disabled={!text.trim()}>{t('send')}</Button>
      </form>
    </Sheet>
  );
}
