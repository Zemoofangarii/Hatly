'use client';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';

/** Camera/gallery picker with preview + retake. */
export default function PhotoPick({ label, hint, file, onChange, required }: { label: string; hint?: string; file: File | null; onChange: (f: File | null) => void; required?: boolean }) {
  const { t } = useI18n();
  const ref = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { if (!file) { setUrl(null); return; } const u = URL.createObjectURL(file); setUrl(u); return () => URL.revokeObjectURL(u); }, [file]);
  return (
    <div className="rounded-2xl border border-line bg-white p-3">
      <div className="mb-2 flex items-center justify-between"><span className="text-sm font-bold">{label}{required && <span className="text-danger"> *</span>}</span>{file && <span className="text-[13px] font-semibold text-brand-700">✓</span>}</div>
      {url ? <img src={url} alt="" className="mb-2 h-40 w-full rounded-xl object-cover" /> : hint && <p className="mb-2 text-[13px] text-muted">{hint}</p>}
      <input ref={ref} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onChange(e.target.files?.[0] ?? null)} />
      <button type="button" onClick={() => ref.current?.click()} className="min-h-11 w-full rounded-xl border border-line bg-slate-50 text-sm font-semibold">📷 {file ? t('d.retake') : t('d.takePhoto')}</button>
    </div>
  );
}
