'use client';
import Link from 'next/link';
import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, useEffect } from 'react';
import { useI18n } from '@/lib/i18n';
import { STATUS, VEHICLE } from '@/lib/status';
import type { Status, Vehicle } from '@/lib/types';

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

export function Button({ variant = 'primary', loading, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'amber'; loading?: boolean }) {
  const v = {
    primary: 'bg-brand-800 text-white hover:bg-brand-700 disabled:bg-slate-300',
    secondary: 'bg-white text-brand-800 border border-line hover:bg-brand-50 disabled:text-slate-400',
    danger: 'bg-danger text-white hover:opacity-90 disabled:bg-slate-300',
    ghost: 'text-brand-800 hover:bg-brand-50',
    amber: 'bg-amber-brand text-white hover:opacity-90 disabled:bg-slate-300',
  }[variant];
  return (
    <button {...p} disabled={p.disabled || loading} className={cx('min-h-12 w-full rounded-2xl px-4 text-[15px] font-semibold transition active:scale-[.99] disabled:cursor-not-allowed', v, className)}>
      {loading ? <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : children}
    </button>
  );
}
export const SmallButton = (p: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost' }) => <Button {...p} className={cx('!min-h-9 !w-auto !rounded-xl !px-3 !text-[13px]', p.className)} />;

export const Card = ({ children, className, tone }: { children: ReactNode; className?: string; tone?: 'brand' | 'amber' | 'gray' | 'danger' }) => (
  <div className={cx('rounded-2xl border p-4', tone === 'brand' ? 'border-brand-500 bg-brand-50' : tone === 'amber' ? 'border-amber-300 bg-amber-50' : tone === 'danger' ? 'border-red-200 bg-red-50' : tone === 'gray' ? 'border-line bg-slate-50' : 'border-line bg-white', className)}>{children}</div>
);

export function Pill({ children, tone = 'gray', className }: { children: ReactNode; tone?: 'green' | 'amber' | 'red' | 'gray' | 'blue'; className?: string }) {
  const c = { green: 'bg-brand-100 text-brand-800', amber: 'bg-amber-100 text-amber-800', red: 'bg-red-100 text-red-800', gray: 'bg-slate-100 text-slate-700', blue: 'bg-sky-100 text-sky-800' }[tone];
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold', c, className)}>{children}</span>;
}
export function StatusPill({ status }: { status: Status }) {
  const { locale } = useI18n(); const s = STATUS[status];
  return <Pill tone={s.tone}>{locale === 'ar' ? s.ar : s.en}</Pill>;
}
export function VehiclePill({ v }: { v: Vehicle | null | undefined }) {
  const { locale } = useI18n(); if (!v) return null;
  return <Pill tone={v === 'motorbike' ? 'amber' : v === 'bicycle' ? 'green' : 'gray'}>{VEHICLE[v].icon} {locale === 'ar' ? VEHICLE[v].ar : VEHICLE[v].en}</Pill>;
}
export function Money({ v, className }: { v: number | null | undefined; className?: string }) {
  const { t } = useI18n(); return <span className={className}>{v == null ? '—' : `${v.toLocaleString('en-US')} ${t('egp')}`}</span>;
}

export function Page({ title, back, right, children, footer, step, wide }: { title?: ReactNode; back?: string | (() => void); right?: ReactNode; children: ReactNode; footer?: ReactNode; step?: string; wide?: boolean }) {
  const { locale } = useI18n();
  return (
    <div className={cx('mx-auto flex min-h-dvh w-full flex-col bg-canvas', wide ? 'max-w-5xl' : 'max-w-[430px]')}>
      {(title || back) && (
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-white/95 px-4 py-3 backdrop-blur">
          {back && (typeof back === 'string'
            ? <Link href={back} aria-label="back" className="grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-lg">{locale === 'ar' ? '→' : '←'}</Link>
            : <button onClick={back} aria-label="back" className="grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-lg">{locale === 'ar' ? '→' : '←'}</button>)}
          <h1 className="flex-1 truncate text-[17px] font-bold">{title}</h1>
          {right}
        </header>
      )}
      <main className="flex-1 space-y-3 px-4 py-4 pb-28">
        {step && <div className="text-[11px] font-bold uppercase tracking-wider text-brand-700">{step}</div>}
        {children}
      </main>
      {footer && <div className="fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-[430px] space-y-2 border-t border-line bg-white px-4 pb-4 pt-3">{footer}</div>}
    </div>
  );
}

const fieldCls = 'min-h-12 w-full rounded-2xl border border-line bg-white px-4 text-[15px] outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100';
export function Field({ label, hint, error, children }: { label?: string; hint?: string; error?: string | null; children: ReactNode }) {
  return <label className="block space-y-1.5">{label && <span className="text-xs font-semibold text-muted">{label}</span>}{children}{hint && <span className="block text-xs text-muted">{hint}</span>}{error && <span className="block text-xs font-medium text-danger">{error}</span>}</label>;
}
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(fieldCls, p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(fieldCls, p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(fieldCls, 'py-3', p.className)} />;

export function Row({ label, value, strong, tone }: { label: ReactNode; value: ReactNode; strong?: boolean; tone?: 'green' }) {
  return <div className="flex items-center justify-between gap-3 py-1 text-sm"><span className={cx(strong ? 'font-bold' : 'text-muted')}>{label}</span><span className={cx(strong ? 'text-base font-bold' : 'font-semibold', tone === 'green' && 'text-brand-700')}>{value}</span></div>;
}

export function Banner({ tone = 'amber', title, children }: { tone?: 'amber' | 'red' | 'gray' | 'green'; title?: ReactNode; children?: ReactNode }) {
  const c = { amber: 'border-amber-200 bg-amber-50 text-amber-900', red: 'border-red-200 bg-red-50 text-red-900', gray: 'border-line bg-slate-50 text-slate-700', green: 'border-brand-200 bg-brand-50 text-brand-800' }[tone];
  return <div className={cx('rounded-2xl border p-4 text-sm', c)}>{title && <div className="mb-0.5 font-bold">{title}</div>}{children}</div>;
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode }) {
  useEffect(() => { if (!open) return; const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={onClose}>
      <div role="dialog" aria-modal className="max-h-[85dvh] w-full max-w-[430px] overflow-y-auto rounded-t-3xl bg-white p-5 pb-8" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200" />
        {title && <h2 className="mb-3 text-lg font-bold">{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return <div className="grid place-items-center gap-2 py-16 text-sm text-muted"><span className="h-7 w-7 animate-spin rounded-full border-[3px] border-brand-200 border-t-brand-700" />{label}</div>;
}
export const Empty = ({ icon = '📦', title, body }: { icon?: string; title: string; body?: string }) => <div className="grid place-items-center gap-1 py-14 text-center"><div className="text-4xl">{icon}</div><div className="font-bold">{title}</div>{body && <div className="max-w-64 text-sm text-muted">{body}</div>}</div>;

/** Circular countdown (offers, approvals). */
export function CountdownRing({ seconds, total, size = 64 }: { seconds: number; total: number; size?: number }) {
  const r = size / 2 - 5, c = 2 * Math.PI * r, p = total > 0 ? Math.min(1, seconds / total) : 0;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90"><circle cx={size / 2} cy={size / 2} r={r} stroke="#e5e7eb" strokeWidth="5" fill="none" /><circle cx={size / 2} cy={size / 2} r={r} stroke={p < 0.25 ? '#f59e0b' : '#10b981'} strokeWidth="5" fill="none" strokeDasharray={c} strokeDashoffset={c * (1 - p)} strokeLinecap="round" /></svg>
      <span className="absolute text-sm font-bold">{seconds}</span>
    </div>
  );
}

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="space-y-3">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-3 text-sm">
          <span className={cx('grid h-7 w-7 place-items-center rounded-full text-xs font-bold', i < current ? 'bg-brand-100 text-brand-800' : i === current ? 'bg-brand-800 text-white' : 'bg-slate-100 text-slate-500')}>{i < current ? '✓' : i + 1}</span>
          <span className={cx(i === current ? 'font-bold' : i < current ? 'text-ink' : 'text-muted')}>{s}</span>
        </li>
      ))}
    </ol>
  );
}

export function LangToggle() {
  const { locale, setLocale } = useI18n();
  return <button onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')} className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-bold">{locale === 'ar' ? 'EN' : 'عربي'}</button>;
}
