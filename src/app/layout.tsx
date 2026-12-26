import type { Metadata, Viewport } from 'next';
import { Figtree, Plus_Jakarta_Sans } from 'next/font/google';
import { Footer, Nav } from '@/components/ui';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

const figtree = Figtree({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-figtree',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'LostLink — MMMUT Gorakhpur Lost & Found',
  description:
    'Modern, security-first campus lost and found desk for Madan Mohan Malaviya University of Technology, Gorakhpur.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f6f7f9',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${jakarta.variable} ${figtree.variable}`}>
      <body className="flex min-h-screen flex-col overflow-x-clip bg-paper text-navy">
        <Nav />
        <main className="flex-1">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
