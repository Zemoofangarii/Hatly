'use client';
import { useEffect, useState } from 'react';
import { registerServiceWorker } from '@/lib/push';
import { useI18n } from '@/lib/i18n';

export function SwRegister() {
  const { t } = useI18n(); const [off, setOff] = useState(false);
  useEffect(() => {
    registerServiceWorker();
    const up = () => setOff(false), down = () => setOff(true);
    setOff(!navigator.onLine); window.addEventListener('online', up); window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  return off ? <div className="fixed inset-x-0 top-0 z-[60] bg-amber-500 px-4 py-2 text-center text-sm font-semibold text-white">{t('offline')}</div> : null;
}
