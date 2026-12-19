'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useProfile } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { isActive } from '@/lib/status';
import { errText } from '@/lib/api';
import type { Order } from '@/lib/types';
import { Banner, Button, Card, Input, LangToggle, Page, Sheet, Spinner, StatusPill } from '@/components/ui';
import MapLazy from '@/components/MapLazy';
import { Bell, PushPrimer } from '@/components/NotificationUI';
import { CATEGORIES, OfflineBanner, POPULAR, pickCurrent, useAddresses } from '@/components/customer/kit';

export default function CustomerHome() {
  const { t, locale } = useI18n();
  const { profile, session, refresh } = useProfile('customer');
  const uid = session?.user.id;
  const { list: addrs, loading: addrLoading, error: addrErr } = useAddresses(uid);
  const cur = pickCurrent(addrs);
  const [active, setActive] = useState<Order[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [name, setName] = useState(''); const [saving, setSaving] = useState(false); const [nameErr, setNameErr] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) return;
    let dead = false;
    const load = async () => {
      const { data, error } = await supabase.from('orders').select('*').eq('customer_id', uid).order('created_at', { ascending: false }).limit(10);
      if (dead) return;
      if (error) { setLoadErr(error.message); return; }
      setLoadErr(null); setActive(((data ?? []) as Order[]).filter((o) => isActive(o.status)));
    };
    load();
    const i = setInterval(load, 15000);
    return () => { dead = true; clearInterval(i); };
  }, [uid]);

  if (!profile) return <Page><Spinner label={t('loading')} /></Page>;
  const needName = !profile.full_name;
  const saveName = async () => {
    setSaving(true); setNameErr(null);
    const { error } = await supabase.from('profiles').update({ full_name: name.trim() }).eq('id', profile.id);
    setSaving(false);
    if (error) setNameErr(errText(error, locale)); else refresh();
  };

  return (
    <Page
      footer={<><Link href="/c/new" className="grid min-h-12 place-items-center rounded-2xl bg-brand-800 px-4 text-[15px] font-semibold text-white">{t('c.startCustom')}</Link>
        <Link href="/c/orders" className="grid min-h-12 place-items-center rounded-2xl border border-line bg-white px-4 text-[15px] font-semibold text-brand-800">{t('c.myOrders')}</Link></>}
    >
      <div className="-mx-4 -mt-4 flex items-center gap-2 border-b border-line bg-white px-4 py-3">
        <Link href="/c/addresses" className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-bold">{t('c.deliverTo')} · {cur ? cur.label : t('c.noAddressShort')} ▾</div>
        </Link>
        <LangToggle />
        <Bell userId={uid} href="/c/notifications" />
        <Link href="/c/settings" aria-label={t('settings')} className="grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-lg">⚙️</Link>
      </div>
      <OfflineBanner />

      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider text-brand-700">{t('c.homeStep')}</div>
        <h1 className="text-3xl font-extrabold">{t('app')}</h1>
        <p className="text-sm text-muted">{t('c.homeTagline')}</p>
      </div>

      {active && active.length > 0 && active.map((o) => (
        <Link key={o.id} href={`/c/order/${o.id}`} className="block">
          <Card tone="brand">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0"><div className="text-[13px] font-bold text-brand-800">{t('c.activeOrder')} · #{o.code}</div>
                <div className="truncate text-sm text-muted">{o.pickup_label} → {o.dropoff_label}</div></div>
              <StatusPill status={o.status} />
            </div>
            <div className="mt-2 text-sm font-semibold text-brand-800">{t('c.trackOrder')} {locale === 'ar' ? '←' : '→'}</div>
          </Card>
        </Link>
      ))}
      {loadErr && <Banner tone="red">{loadErr}</Banner>}

      {addrLoading ? <div className="h-44 animate-pulse rounded-2xl bg-slate-100" /> : cur?.pt ? (
        <Card className="overflow-hidden !p-0">
          <MapLazy height={150} center={cur.pt} points={[{ ...cur.pt, kind: 'home' }]} />
          <div className="px-4 py-3 text-[13px] font-semibold text-muted">📍 {cur.line}</div>
        </Card>
      ) : (
        <Card tone="amber">
          <div className="font-bold">{t('c.noAddressTitle')}</div>
          <p className="mb-3 text-sm">{t('c.noAddressBody')}</p>
          <Link href="/c/addresses/new" className="grid min-h-11 place-items-center rounded-2xl bg-brand-800 text-sm font-semibold text-white">{t('c.addAddress')}</Link>
        </Card>
      )}
      {addrErr && <Banner tone="red">{addrErr}</Banner>}

      <h2 className="pt-2 text-xl font-bold">{t('c.whereBuy')}</h2>
      <Link href="/c/new" className="block rounded-2xl border border-brand-500 bg-brand-50 p-4">
        <div className="flex items-center justify-between font-bold"><span>{t('c.anyShop')}</span><span>{locale === 'ar' ? '←' : '→'}</span></div>
        <div className="text-sm text-muted">{t('c.anyShopBody')}</div>
      </Link>

      <div className="pt-1 text-sm text-muted">{t('c.quickCats')}</div>
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <Link key={c.key} href={`/c/new?shop=${encodeURIComponent(t(`c.cat.${c.key}`))}`} className="grid min-h-11 place-items-center rounded-full border border-line bg-white px-4 text-[13px] font-bold">{c.icon} {t(`c.cat.${c.key}`)}</Link>
        ))}
      </div>

      <h2 className="pt-2 text-lg font-bold">{t('c.popular')}</h2>
      <div className="grid grid-cols-2 gap-3">
        {POPULAR.map((s) => (
          <Link key={s.name} href={`/c/new?shop=${encodeURIComponent(s.name)}`} className="rounded-2xl border border-line bg-white p-4">
            <div className="font-bold">{s.name}</div><div className="text-sm text-muted">{s.km} {t('km')}</div>
          </Link>
        ))}
      </div>
      {active && active.length === 0 && <p className="text-center text-[13px] text-muted">{t('c.noActive')}</p>}

      <PushPrimer userId={uid} />
      <Sheet open={needName} onClose={() => {}} title={t('c.welcomeTitle')}>
        <p className="mb-3 text-sm text-muted">{t('c.welcomeBody')}</p>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('fullName')} autoComplete="name" />
        {nameErr && <div className="mt-2 text-xs font-medium text-danger">{nameErr}</div>}
        <div className="mt-3"><Button loading={saving} disabled={name.trim().length < 2} onClick={saveName}>{t('continue')}</Button></div>
      </Sheet>
    </Page>
  );
}
