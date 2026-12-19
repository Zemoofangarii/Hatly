import type { Metadata, Viewport } from 'next';
import { ReactNode } from 'react';
import './globals.css';
import { I18nProvider } from '@/lib/i18n';
import { SwRegister } from '@/components/SwRegister';

export const metadata: Metadata = { title: 'Hatly · هاتلى', description: 'Anything from any local shop', manifest: '/manifest.webmanifest', icons: { icon: '/icon.svg' } };
export const viewport: Viewport = { themeColor: '#065f46', width: 'device-width', initialScale: 1, maximumScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body><I18nProvider>{children}<SwRegister /></I18nProvider></body>
    </html>
  );
}
