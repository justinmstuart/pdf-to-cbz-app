import type { Metadata } from 'next';
import { Press_Start_2P, Orbitron } from 'next/font/google';
import './globals.css';

const pressStart2P = Press_Start_2P({
  variable: '--font-press-start-2p',
  weight: '400',
  subsets: ['latin'],
});

const orbitron = Orbitron({
  variable: '--font-orbitron',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'PDF to CBZ Converter',
  description:
    'Convert PDF files into CBZ archives compatible with e-readers and comic book readers.',
  openGraph: {
    title: 'PDF to CBZ Converter',
    description:
      'Convert PDF files into CBZ archives compatible with e-readers and comic book readers.',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'PDF to CBZ Converter',
    description:
      'Convert PDF files into CBZ archives compatible with e-readers and comic book readers.',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${pressStart2P.variable} ${orbitron.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
