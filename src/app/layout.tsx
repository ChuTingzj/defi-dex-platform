import type { Metadata } from 'next';
import { QueryProvider } from '@/providers/QueryProvider';
import { Web3Provider } from '@/providers/Web3Provider';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { NetworkGuard } from '@/components/wallet/NetworkGuard';
import './globals.css';

export const metadata: Metadata = {
  title: 'DeFi Platform — Multi-chain Swap, Liquidity & Staking',
  description:
    '安全、高效的多链 DeFi 平台，支持 Ethereum、BSC、Polygon 上的 Swap、流动性提供与质押挖矿。',
  openGraph: {
    title: 'DeFi Platform',
    description: 'Multi-chain Swap, Liquidity & Staking',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body className="flex min-h-screen flex-col antialiased">
        <QueryProvider>
          <Web3Provider>
            <Header />
            <NetworkGuard>
              <main className="flex-1 py-8 px-4">{children}</main>
            </NetworkGuard>
            <Footer />
          </Web3Provider>
        </QueryProvider>
      </body>
    </html>
  );
}
