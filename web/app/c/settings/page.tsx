'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { errText } from '@/lib/api';
import { useProfile } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Banner, Button, Card, Field, Input, Page, Sheet, Spinner } from '@/components/ui';
import { NotificationPrefs } from '@/components/NotificationUI';
import { cx } from '@/components/customer/kit';

const RESTRICTED = ['prescription', 'alcohol', 'tobacco', 'cash', 'idMeds', 'illegal'];

export default function Settings() {
  const { t, locale, setLocale } = useI18n();
  const router = useRouter();
  const { profile, session, refresh } = useProfile('customer');
  const [name, setName] = useState(''); const [saving, setSaving] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [restricted, setRestricted] = useState(false); const [out, setOut] = useState(false);
  useEffect(() => { if (profile) setName(profile.full_name ?? ''); }, [profile]);
  if (!profile) return <Page title={t('settings')} back="/c"><Spinner label={t('loading')} /></Page>;

  const save = async () => {
    setSaving(true); setMsg(null);
    const { error } = await supabase.from('profiles').update({ full_name: name.trim() }).eq('id', profile.id);
    setSaving(false);
    if (error) setMsg({ ok: false, text: errText(error, locale) }); else { setMsg({ ok: true, text: t('c.saved') }); refresh(); }
  };
  const lang = (l: 'ar' | 'en') => { setLocale(l); supabase.from('profiles').update({ locale: l }).eq('id', profile.id).then(() => {}); };
  const logout = async () => { setOut(true); await supabase.auth.signOut(); router.replace('/login'); };

  return (
    <Page title={t('settings')} back="/c">
      <Card>
        <Field label={t('fullName')}><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field>
        <div className="mt-1 text-[13px] text-muted" dir="ltr">{session?.user.email ?? profile.phone}</div>
        {msg && <div className={cx('mt-2 text-xs font-medium', msg.ok ? 'text-brand-700' : 'text-danger')}>{msg.text}</div>}
        <div className="mt-3"><Button loading={saving} disabled={name.trim().length < 2 || name.trim() === (profile.full_name ?? '')} onClick={save}>{t('save')}</Button></div>
      </Card>

      <Card>
        <div className="mb-2 text-sm font-bold">{t('language')}</div>
        <div className="grid grid-cols-2 gap-2">
          {(['ar', 'en'] as const).map((l) => <button key={l} onClick={() => lang(l)} className={cx('min-h-12 rounded-2xl border font-bold', locale === l ? 'border-brand-800 bg-brand-800 text-white' : 'border-line bg-white')}>{l === 'ar' ? 'العربية' : 'English'}</button>)}
        </div>
      </Card>

      <h2 className="pt-1 text-sm font-bold uppercase tracking-wide text-muted">{t('notifications')}</h2>
      <NotificationPrefs userId={profile.id} />

      <Link href="/c/addresses" className="flex min-h-12 items-center justify-between rounded-2xl border border-line bg-white px-4 font-semibold">📍 {t('c.addresses')}<span>{locale === 'ar' ? '←' : '→'}</span></Link>
      <button onClick={() => setRestricted(true)} className="flex min-h-12 w-full items-center justify-between rounded-2xl border border-line bg-white px-4 font-semibold">🚫 {t('c.restrictedTitle')}<span>{locale === 'ar' ? '←' : '→'}</span></button>
      <Button variant="secondary" loading={out} onClick={logout}>{t('logout')}</Button>

      <Sheet open={restricted} onClose={() => setRestricted(false)} title={`🚫 ${t('c.restrictedTitle')}`}>
        <p className="mb-3 text-sm text-muted">{t('c.restrictedBody')}</p>
        <ul className="mb-4 space-y-2">{RESTRICTED.map((k) => <li key={k} className="flex items-center gap-2 text-sm">❌ {t(`c.restricted.${k}`)}</li>)}</ul>
        <Banner tone="gray">{t('c.restrictedNote')}</Banner>
        <div className="mt-3"><Button onClick={() => setRestricted(false)}>{t('c.gotIt')}</Button></div>
      </Sheet>
    </Page>
  );
}
