'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import { Banner, Button, Field, Input, LangToggle, Page } from '@/components/ui';

function Login() {
  const { t } = useI18n(); const router = useRouter(); const sp = useSearchParams();
  const role = sp.get('role') ?? 'customer'; const next = sp.get('next');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [code, setCode] = useState(''); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const [mail, setMail] = useState('');

  async function send() {
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.signInWithOtp({ email: mail.trim() });
    setBusy(false); if (error) setErr(error.message); else setStep('code');
  }
  async function verify() {
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.verifyOtp({ email: mail.trim(), token: code, type: 'email' });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    router.replace(next ?? (role === 'courier' ? '/d' : '/c'));
  }
  async function adminLogin() {
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password: pw });
    setBusy(false); if (error) setErr(error.message); else router.replace('/admin');
  }

  if (role === 'admin') return (
    <Page title="Hatly Admin" right={<LangToggle />}>
      <Field label="Email"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></Field>
      <Field label="Password"><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></Field>
      {err && <Banner tone="red">{err}</Banner>}
      <Button onClick={adminLogin} loading={busy} disabled={!email || !pw}>{t('continue')}</Button>
    </Page>
  );
  return (
    <Page title={`${t('app')} · ${role === 'courier' ? t('iAmCourier') : t('iAmCustomer')}`} right={<LangToggle />}>
      {step === 'email' ? (<>
        <Field label="Email"><Input type="email" placeholder="name@example.com" value={mail} onChange={(e) => setMail(e.target.value)} dir="ltr" autoComplete="email" autoFocus /></Field>
        {err && <Banner tone="red">{err}</Banner>}
        <Button onClick={send} loading={busy} disabled={!/^\S+@\S+\.\S+$/.test(mail.trim())}>{t('sendCode')}</Button>
      </>) : (<>
        <Field label={t('otp')}><Input inputMode="numeric" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" className="text-center text-2xl tracking-[.5em]" autoFocus /></Field>
        {err && <Banner tone="red">{err}</Banner>}
        <Button onClick={verify} loading={busy} disabled={code.length < 6}>{t('verify')}</Button>
        <Button variant="ghost" onClick={() => setStep('email')}>{t('resend')}</Button>
      </>)}
    </Page>
  );
}
export default function LoginPage() { return <Suspense><Login /></Suspense>; }
