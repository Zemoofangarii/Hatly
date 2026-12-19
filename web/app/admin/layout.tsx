'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useMemo } from 'react';
import { useProfile } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { LangToggle, Spinner } from '@/components/ui';
import { Bell } from '@/components/NotificationUI';
import { ACCESS, AdminCtx, Avatar, cx, NoAccess, Section } from '@/components/admin/kit';
import type { AdminRole } from '@/lib/types';

const NAV: { s: Section; href: string; icon: string; key: string }[] = [
  { s: 'overview', href: '/admin', icon: '▦', key: 'a.nav.overview' },
  { s: 'orders', href: '/admin/orders', icon: '🧾', key: 'a.nav.orders' },
  { s: 'map', href: '/admin/map', icon: '🗺️', key: 'a.nav.map' },
  { s: 'couriers', href: '/admin/couriers', icon: '🏍️', key: 'a.nav.couriers' },
  { s: 'customers', href: '/admin/customers', icon: '👥', key: 'a.nav.customers' },
  { s: 'issues', href: '/admin/issues', icon: '🛟', key: 'a.nav.issues' },
  { s: 'pricing', href: '/admin/pricing', icon: '🎚️', key: 'a.nav.pricing' },
  { s: 'finance', href: '/admin/finance', icon: '📊', key: 'a.nav.finance' },
  { s: 'settings', href: '/admin/settings', icon: '⚙️', key: 'a.nav.settings' },
];
function sectionOf(path: string): Section {
  const seg = path.split('/')[2] ?? '';
  return (NAV.find((n) => n.href.split('/')[2] === seg)?.s ?? 'overview') as Section;
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const path = usePathname(); const router = useRouter();
  const { profile } = useProfile('admin');
  const role = profile?.admin_role as AdminRole | null | undefined;
  const ctx = useMemo(() => profile && {
    profile,
    can: (s: Section) => !!role && !profile.blocked && ACCESS[role].includes(s),
    hasRole: (...r: AdminRole[]) => !!role && (role === 'super' || r.includes(role)),
  }, [profile, role]);

  if (!profile || !ctx) return <div className="grid min-h-dvh place-items-center"><Spinner label={t('loading')} /></div>;
  const allowed = ctx.can('overview');
  const section = path === '/admin/alerts' ? 'overview' : sectionOf(path);
  const logout = async () => { await supabase.auth.signOut(); router.replace('/login?role=admin'); };

  return (
    <AdminCtx.Provider value={ctx}>
      <div className="flex min-h-dvh bg-canvas">
        <aside className="sticky top-0 flex h-dvh w-64 shrink-0 flex-col border-e border-line bg-white">
          <div className="flex items-center gap-3 px-5 py-5">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-800 text-lg text-white">🛵</div>
            <div><div className="font-bold leading-tight">{t('app')}</div><div className="text-xs text-muted">{t('a.console')}</div></div>
          </div>
          <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
            {allowed && NAV.filter((n) => ctx.can(n.s)).map((n) => {
              const on = n.href === '/admin' ? path === '/admin' : path.startsWith(n.href);
              return (
                <Link key={n.s} href={n.href} className={cx('flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition', on ? 'bg-brand-100 text-brand-800' : 'text-muted hover:bg-slate-50 hover:text-ink')}>
                  <span className="w-5 text-center">{n.icon}</span>{t(n.key)}
                </Link>
              );
            })}
          </nav>
          <div className="flex items-center gap-3 border-t border-line p-4">
            <Avatar name={profile.full_name} />
            <div className="min-w-0 flex-1"><div className="truncate text-sm font-bold">{profile.full_name ?? '—'}</div><div className="text-xs text-muted">{role ? t(`a.role.${role}`) : '—'}</div></div>
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex items-center justify-end gap-3 border-b border-line bg-white/95 px-8 py-3 backdrop-blur">
            <LangToggle />
            <Bell userId={profile.id} href="/admin/alerts" />
            <div className="flex items-center gap-2 ps-2"><Avatar name={profile.full_name} /><div className="text-sm leading-tight"><div className="font-bold">{profile.full_name ?? '—'}</div><div className="text-xs text-muted">{role ? t(`a.role.${role}`) : '—'}</div></div></div>
            <button onClick={logout} className="rounded-xl border border-line px-3 py-2 text-xs font-bold hover:bg-slate-50">{t('logout')}</button>
          </header>
          <main className="min-w-0 flex-1 px-8 py-6">{!allowed || (section !== 'overview' && !ctx.can(section)) ? <NoAccess /> : children}</main>
        </div>
      </div>
    </AdminCtx.Provider>
  );
}
