'use client';
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import { errText } from '@/lib/api';
import { useLatest } from '@/lib/hooks';
import { Banner, Button, Empty, Spinner, Textarea } from '@/components/ui';
import type { AdminRole, Profile } from '@/lib/types';

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

/* ───────── access control */
export type Section = 'overview' | 'orders' | 'map' | 'couriers' | 'customers' | 'pricing' | 'finance' | 'issues' | 'settings';
export const ACCESS: Record<AdminRole, Section[]> = {
  super: ['overview', 'orders', 'map', 'couriers', 'customers', 'pricing', 'finance', 'issues', 'settings'],
  ops: ['overview', 'orders', 'map', 'couriers', 'pricing', 'settings'],
  finance: ['overview', 'finance'],
  support: ['overview', 'orders', 'customers', 'issues'],
};
type AdminCtxT = { profile: Profile; can: (s: Section) => boolean; hasRole: (...r: AdminRole[]) => boolean };
export const AdminCtx = createContext<AdminCtxT>(null as any);
export const useAdmin = () => useContext(AdminCtx);

/* ───────── data hooks */
/** Unwraps a supabase response, throwing on error. */
export async function ok<T = any>(p: PromiseLike<{ data: T | null; error: any }>): Promise<T> {
  const r = await p; if (r.error) throw new Error(r.error.message ?? 'ERROR'); return (r.data ?? ([] as any)) as T;
}
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[], pollMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const ref = useLatest(fn);
  const seq = useRef(0);
  const load = useCallback(async (silent?: boolean) => {
    const my = ++seq.current;
    if (!silent) setLoading(true);
    try { const d = await ref.current(); if (my === seq.current) { setData(d); setError(null); } }
    catch (e: any) { if (my === seq.current) setError(e?.message ?? String(e)); }
    if (my === seq.current) setLoading(false);
  }, [ref]);
  useEffect(() => {
    load();
    if (!pollMs) return;
    const i = setInterval(() => load(true), pollMs);
    return () => clearInterval(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error, loading, reload: () => load(true) };
}
/** Calls `cb` (debounced) whenever one of the tables changes. */
export function useRealtime(tables: string[], cb: () => void, key = 'rt') {
  const ref = useLatest(cb);
  useEffect(() => {
    let timer: any;
    const fire = () => { clearTimeout(timer); timer = setTimeout(() => ref.current(), 400); };
    let ch = supabase.channel(`admin:${key}:${Math.random().toString(36).slice(2, 7)}`);
    for (const table of tables) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table }, fire);
    ch.subscribe();
    return () => { clearTimeout(timer); supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables.join(','), key]);
}
export function useDebounced<T>(v: T, ms = 350) {
  const [d, setD] = useState(v);
  useEffect(() => { const i = setTimeout(() => setD(v), ms); return () => clearTimeout(i); }, [v, ms]);
  return d;
}
/** id → full_name */
export async function namesFor(ids: (string | null | undefined)[]): Promise<Record<string, string>> {
  const u = Array.from(new Set(ids.filter(Boolean) as string[])); if (!u.length) return {};
  const rows = await ok<any[]>(supabase.from('profiles').select('id, full_name').in('id', u));
  return Object.fromEntries(rows.map((r) => [r.id, r.full_name ?? '—']));
}
export function useSignedUrl(bucket: string, path: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    setUrl(null); if (!path) return; let dead = false;
    supabase.storage.from(bucket).createSignedUrl(path, 600).then(({ data }) => { if (!dead) setUrl(data?.signedUrl ?? null); });
    return () => { dead = true; };
  }, [bucket, path]);
  return url;
}
export function SignedImg({ bucket, path, alt, className }: { bucket: string; path: string | null | undefined; alt: string; className?: string }) {
  const { t } = useI18n(); const url = useSignedUrl(bucket, path);
  if (!path) return <div className="grid h-32 place-items-center rounded-xl border border-dashed border-line text-xs text-muted">{t('a.noFile')}</div>;
  if (!url) return <div className="h-32 animate-pulse rounded-xl bg-slate-100" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={alt} className={cx('max-h-72 w-full rounded-xl border border-line object-contain bg-slate-50', className)} /></a>;
}

/* ───────── formatting */
export const fmtDT = (iso: string | null | undefined, locale = 'en') => (iso ? new Date(iso).toLocaleString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export const fmtD = (iso: string | null | undefined, locale = 'en') => (iso ? new Date(iso).toLocaleDateString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB') : '—');
export function age(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return '—'; const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (m < 60) return `${m}m`; if (m < 1440) return `${Math.floor(m / 60)}h ${m % 60}m`; return `${Math.floor(m / 1440)}d`;
}
export const ageMin = (iso: string | null | undefined, now = Date.now()) => (iso ? (now - new Date(iso).getTime()) / 60000 : 0);
export const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* ───────── layout bits */
export function PageHead({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-bold tracking-tight">{title}</h1>{sub && <p className="mt-0.5 text-sm text-muted">{sub}</p>}</div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}
export function Panel({ title, right, children, className, pad = true }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx('rounded-2xl border border-line bg-white', className)}>
      {(title || right) && <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5"><h2 className="text-[15px] font-bold">{title}</h2>{right && <div className="text-xs text-muted">{right}</div>}</header>}
      <div className={pad ? 'p-5' : ''}>{children}</div>
    </section>
  );
}
export function Kpi({ label, value, sub, icon, tone }: { label: string; value: ReactNode; sub?: ReactNode; icon?: string; tone?: 'amber' | 'green' | 'red' }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-5">
      <div className="flex items-center justify-between text-sm font-semibold text-muted"><span>{label}</span>{icon && <span className="text-lg">{icon}</span>}</div>
      <div className={cx('mt-3 text-3xl font-bold tabular-nums', tone === 'red' && 'text-danger', tone === 'amber' && 'text-amber-700')}>{value}</div>
      {sub && <div className="mt-1 text-xs font-medium text-brand-700">{sub}</div>}
    </div>
  );
}
export function Tabs<K extends string>({ tabs, value, onChange }: { tabs: { k: K; label: string; count?: number | null }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-line">
      {tabs.map((x) => (
        <button key={x.k} onClick={() => onChange(x.k)} className={cx('-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold', value === x.k ? 'border-brand-700 text-brand-800' : 'border-transparent text-muted hover:text-ink')}>
          {x.label}{x.count != null && <span className="ms-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px]">{x.count}</span>}
        </button>
      ))}
    </div>
  );
}
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => { if (!open) return; const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div role="dialog" aria-modal className={cx('max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-white p-6 shadow-xl', wide ? 'max-w-2xl' : 'max-w-md')} onClick={(e) => e.stopPropagation()}>
        {title && <h2 className="mb-4 text-lg font-bold">{title}</h2>}
        {children}
        {footer && <div className="mt-5 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}
/** Confirmation dialog with optional required reason; shows pending + error state. */
export function ConfirmDialog({ open, onClose, title, body, confirmLabel, danger, reason, onConfirm }: {
  open: boolean; onClose: () => void; title: ReactNode; body?: ReactNode; confirmLabel?: string; danger?: boolean;
  reason?: 'required' | 'optional'; onConfirm: (reason: string) => Promise<unknown>;
}) {
  const { t, locale } = useI18n();
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setText(''); setErr(null); setBusy(false); } }, [open]);
  const go = async () => {
    setBusy(true); setErr(null);
    try { await onConfirm(text.trim()); onClose(); } catch (e: any) { setErr(errText(e, locale)); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={busy ? () => {} : onClose} title={title}
      footer={<><Btn variant="secondary" onClick={onClose} disabled={busy}>{t('cancel')}</Btn><Btn variant={danger ? 'danger' : 'primary'} onClick={go} loading={busy} disabled={reason === 'required' && !text.trim()}>{confirmLabel ?? t('confirm')}</Btn></>}>
      {body && <div className="mb-3 text-sm text-muted">{body}</div>}
      {reason && <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={reason === 'required' ? t('a.reasonRequired') : t('a.reasonOptional')} />}
      {err && <div className="mt-3"><Banner tone="red">{err}</Banner></div>}
    </Modal>
  );
}
/** Compact button (shared Button is mobile-sized). */
export function Btn({ variant = 'primary', className, ...p }: Parameters<typeof Button>[0]) {
  return <Button {...p} variant={variant} className={cx('!min-h-9 !w-auto !rounded-xl !px-3.5 !text-[13px]', className)} />;
}
export const inputCls = '!min-h-10 !rounded-xl !px-3 !text-sm';

/* ───────── tables */
export function Table({ children, maxH = 'max-h-[calc(100vh-300px)]' }: { children: ReactNode; maxH?: string }) {
  return <div className={cx('overflow-auto rounded-2xl border border-line bg-white', maxH)}><table className="w-full border-collapse text-sm">{children}</table></div>;
}
export const Th = ({ children, className }: { children?: ReactNode; className?: string }) => <th className={cx('sticky top-0 z-10 whitespace-nowrap border-b border-line bg-slate-50 px-4 py-3 text-start text-xs font-bold uppercase tracking-wide text-muted', className)}>{children}</th>;
export const Td = ({ children, className, onClick }: { children?: ReactNode; className?: string; onClick?: () => void }) => <td onClick={onClick} className={cx('border-b border-line/70 px-4 py-3 align-middle', className)}>{children}</td>;
export function TableState({ loading, error, empty, cols, onRetry }: { loading: boolean; error: string | null; empty: boolean; cols: number; onRetry?: () => void }) {
  const { t } = useI18n();
  if (loading) return <tr><td colSpan={cols}><Spinner label={t('loading')} /></td></tr>;
  if (error) return <tr><td colSpan={cols} className="p-6"><Banner tone="red" title={t('a.loadError')}>{error} {onRetry && <button className="ms-2 font-bold underline" onClick={onRetry}>{t('retry')}</button>}</Banner></td></tr>;
  if (empty) return <tr><td colSpan={cols}><Empty icon="🗂️" title={t('noData')} /></td></tr>;
  return null;
}
export const PAGE = 25;
export function Pager({ page, total, onPage, size = PAGE }: { page: number; total: number; onPage: (p: number) => void; size?: number }) {
  const { t } = useI18n(); const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="mt-3 flex items-center justify-between text-sm text-muted">
      <span>{total ? t('a.showing', { from: page * size + 1, to: Math.min(total, (page + 1) * size), total }) : ''}</span>
      <div className="flex items-center gap-2">
        <Btn variant="secondary" disabled={page === 0} onClick={() => onPage(page - 1)}>{t('a.prev')}</Btn>
        <span className="tabular-nums">{page + 1} / {pages}</span>
        <Btn variant="secondary" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>{t('a.next')}</Btn>
      </div>
    </div>
  );
}
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="min-h-10 w-64 rounded-xl border border-line bg-white px-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100" />;
}
export const selCls = 'min-h-10 rounded-xl border border-line bg-white px-3 text-sm outline-none focus:border-brand-500';
export function NoAccess() {
  const { t } = useI18n();
  return <div className="grid min-h-[60vh] place-items-center"><Empty icon="🔒" title={t('a.noAccess')} body={t('a.noAccessBody')} /></div>;
}
export function Guard({ section, children }: { section: Section; children: ReactNode }) {
  const { can } = useAdmin(); return can(section) ? <>{children}</> : <NoAccess />;
}
export const Avatar = ({ name }: { name?: string | null }) => <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-100 text-xs font-bold text-brand-800">{(name ?? '?').trim().slice(0, 2).toUpperCase()}</span>;
export const VERIF_TONE: Record<string, 'green' | 'amber' | 'red' | 'gray' | 'blue'> = { draft: 'gray', pending_id: 'amber', active: 'green', rejected: 'red', suspended: 'red' };
