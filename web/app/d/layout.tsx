'use client';
import { ReactNode } from 'react';
import { CourierProvider } from '@/components/courier/ctx';

export default function CourierLayout({ children }: { children: ReactNode }) {
  return <CourierProvider>{children}</CourierProvider>;
}
