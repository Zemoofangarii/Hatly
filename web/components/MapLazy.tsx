'use client';
import dynamic from 'next/dynamic';
export type { MapPoint } from './Map';
const MapLazy = dynamic(() => import('./Map'), { ssr: false, loading: () => <div className="h-56 animate-pulse rounded-2xl bg-slate-100" /> });
export default MapLazy;
