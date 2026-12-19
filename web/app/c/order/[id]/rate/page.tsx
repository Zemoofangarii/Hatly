'use client';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { errText } from '@/lib/api';
import { useOrder, useProfile } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Banner, Button, Card, Page, Spinner, Textarea } from '@/components/ui';
import { OfflineBanner, Stars, cx } from '@/components/customer/kit';
import { useCourierName } from '@/components/customer/orderHooks';

const TAGS = ['fast', 'polite', 'goodComms', 'carefulItems', 'followedNotes'];
const TIPS = [0, 5, 10, 20];

export default function Rate() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useI18n();
  const router = useRouter();
  const { session } = useProfile('customer');
  const { order, error } = useOrder(id);
  const name = useCourierName(order?.courier_id, order?.id);
  const [stars, setStars] = useState(0); const [tags, setTags] = useState<string[]>([]); const [comment, setComment] = useState(''); const [tip, setTip] = useState(0);
  const [done, setDone] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false); const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    supabase.from('ratings').select('order_id').eq('order_id', id).eq('from_id', session.user.id).maybeSingle().then(({ data }) => setDone(!!data));
  }, [id, session]);

  if (error) return <Page title={t('rate')} back={`/c/order/${id}`}><Banner tone="red">{error}</Banner></Page>;
  if (!order || done === null) return <Page title={t('rate')} back={`/c/order/${id}`}><Spinner label={t('loading')} /></Page>;

  const submit = async () => {
    if (!session || !order.courier_id) return;
    setSaving(true); setErr(null);
    // TODO: tips are cash to the courier and have no column yet — stored as text in the comment until a `tip` column is exposed to customers.
    const text = [comment.trim(), tip > 0 ? `[tip:${tip}]` : ''].filter(Boolean).join(' ');
    const { error: e } = await supabase.from('ratings').insert({ order_id: id, from_id: session.user.id, to_id: order.courier_id, stars, tags, comment: text || null });
    setSaving(false);
    if (e) setErr(e.code === '23505' ? t('c.alreadyRated') : errText(e, locale)); else setDone(true);
  };

  if (done || order.status !== 'DELIVERED') {
    return (
      <Page title={t('rate')} back={`/c/order/${id}`} footer={<Button onClick={() => router.replace('/c')}>{t('c.backHome')}</Button>}>
        <div className="grid place-items-center gap-1 py-10 text-center"><div className="text-5xl">{done ? '🙏' : '⏳'}</div><h2 className="text-2xl font-extrabold">{done ? t('c.thanksTitle') : t('c.rateAfterDelivery')}</h2>{done && <p className="text-sm text-muted">{t('c.thanksBody')}</p>}</div>
      </Page>
    );
  }
  return (
    <Page title={t('rate')} back={`/c/order/${id}`} step={`#${order.code}`} footer={<><Button loading={saving} disabled={stars === 0} onClick={submit}>{t('submit')}</Button><Button variant="ghost" onClick={() => router.replace('/c')}>{t('c.skip')}</Button></>}>
      <OfflineBanner />
      <h2 className="text-center text-2xl font-extrabold">{t('c.howWas', { name: name ?? t('c.yourCourier') })}</h2>
      <Stars value={stars} onChange={setStars} />
      {stars > 0 && (
        <>
          <div className="flex flex-wrap justify-center gap-2">
            {TAGS.map((k) => <button key={k} onClick={() => setTags((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]))} className={cx('min-h-11 rounded-full border px-4 text-[13px] font-bold', tags.includes(k) ? 'border-brand-800 bg-brand-800 text-white' : 'border-line bg-white')}>{t(`c.tag.${k}`)}</button>)}
          </div>
          <Textarea rows={3} maxLength={300} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t('c.commentPh')} />
          <Card>
            <div className="mb-2 font-bold">{t('c.tipTitle')}</div>
            <div className="grid grid-cols-4 gap-2">
              {TIPS.map((v) => <button key={v} onClick={() => setTip(v)} className={cx('min-h-11 rounded-2xl border text-sm font-bold', tip === v ? 'border-brand-800 bg-brand-50 text-brand-800' : 'border-line')}>{v === 0 ? t('c.noTip') : `${v} ${t('egp')}`}</button>)}
            </div>
            <p className="mt-2 text-[13px] text-muted">{t('c.tipNote')}</p>
          </Card>
        </>
      )}
      {err && <Banner tone="red">{err}</Banner>}
    </Page>
  );
}
