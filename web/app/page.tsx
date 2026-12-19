'use client';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { LangToggle } from '@/components/ui';

export default function Landing() {
  const { t } = useI18n();
  return (
    <div className="mx-auto flex min-h-dvh max-w-[430px] flex-col justify-between px-6 py-10">
      <div className="flex justify-end"><LangToggle /></div>
      <div className="space-y-3 text-center">
        <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-brand-800 text-4xl">🛵</div>
        <h1 className="text-4xl font-extrabold text-brand-800">{t('app')}</h1>
        <p className="text-muted">{t('tagline')}</p>
      </div>
      <div className="space-y-3">
        <Link href="/c" className="block rounded-2xl bg-brand-800 py-4 text-center font-bold text-white">{t('iAmCustomer')}</Link>
        <Link href="/d" className="block rounded-2xl border border-line bg-white py-4 text-center font-bold text-brand-800">{t('iAmCourier')}</Link>
        <Link href="/admin" className="block pt-2 text-center text-xs text-slate-400">Admin</Link>
      </div>
    </div>
  );
}
