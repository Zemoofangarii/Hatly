'use client';
import { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { api, errText } from '@/lib/api';
import { Banner, Field, Input, Money, Select, Textarea } from '@/components/ui';
import { Btn, Modal } from './kit';

/** A6 — record a courier's payment of commission. Caller must only render for super/finance. */
export function SettleModal({ open, onClose, courierId, name, owed, onDone }: { open: boolean; onClose: () => void; courierId: string; name: string; owed: number; onDone: () => void }) {
  const { t, locale } = useI18n();
  const [amount, setAmount] = useState(''); const [method, setMethod] = useState('cash'); const [ref, setRef] = useState(''); const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [okMsg, setOk] = useState<number | null>(null);
  useEffect(() => { if (open) { setAmount(String(Math.max(owed, 0))); setMethod('cash'); setRef(''); setNote(''); setErr(null); setOk(null); } }, [open, owed]);
  const n = Number(amount); const valid = Number.isInteger(n) && n > 0 && n <= owed;
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api.settle({ courier_id: courierId, amount: n, method, reference: ref.trim() || undefined, note: note.trim() || undefined });
      setOk(r.balance); onDone();
    } catch (e: any) {
      setErr(e?.code === 'DUPLICATE_REFERENCE' ? t('a.settle.dup') : e?.code === 'OVERPAYMENT' ? `${errText(e, locale)} (${e.extra?.owed ?? owed})` : errText(e, locale));
    }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={busy ? () => {} : onClose} title={`${t('a.settle')} · ${name}`}
      footer={okMsg != null ? <Btn onClick={onClose}>{t('close')}</Btn> : <><Btn variant="secondary" onClick={onClose} disabled={busy}>{t('cancel')}</Btn><Btn onClick={go} loading={busy} disabled={!valid}>{t('confirm')}</Btn></>}>
      {okMsg != null ? <Banner tone="green" title={`✓ ${t('a.settle.done')}`}>{t('a.settle.newBalance')}: <Money v={okMsg} /></Banner> : (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-amber-50 px-4 py-3 text-sm"><span>{t('a.owed')}</span><b><Money v={owed} /></b></div>
          <Field label={t('a.amount')} error={amount && !valid ? t('a.settle.invalid', { max: owed }) : null}><Input type="number" inputMode="numeric" min={1} max={owed} value={amount} onChange={(e) => setAmount(e.target.value)} className="!min-h-10 !rounded-xl" /></Field>
          <Field label={t('a.method')}><Select value={method} onChange={(e) => setMethod(e.target.value)} className="!min-h-10 !rounded-xl"><option value="cash">{t('a.m.cash')}</option><option value="instapay">InstaPay</option><option value="wallet">{t('a.m.wallet')}</option></Select></Field>
          <Field label={t('a.reference')}><Input value={ref} onChange={(e) => setRef(e.target.value)} className="!min-h-10 !rounded-xl" /></Field>
          <Field label={t('a.note')}><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="flex items-center justify-between rounded-xl bg-brand-50 px-4 py-3 text-sm"><span>{t('a.settle.newBalance')}</span><b><Money v={valid ? owed - n : owed} /></b></div>
          {err && <Banner tone="red">{err}</Banner>}
        </div>
      )}
    </Modal>
  );
}
