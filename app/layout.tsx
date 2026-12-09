import type { Metadata, Viewport } from 'next';
import { Toaster } from '@/components/ui/sonner';
import './globals.css';

export const metadata: Metadata = {
  title: 'FABI IMPARABLE',
  description: 'Captura, foco diario de 3 y seguimiento de WhatsApp, sin saturación.',
};

export const viewport: Viewport = { themeColor: '#1c1c1c', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className="dark">
      <body className="min-h-dvh font-sans">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
