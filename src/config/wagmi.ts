'use client';

import { getDefaultConfig } from '@rainbow-me/rainbowkit';
import { mainnet, bsc, polygon } from 'wagmi/chains';

export const wagmiConfig = getDefaultConfig({
  appName: 'DeFi Platform',
  projectId: process.env.NEXT_PUBLIC_WC_PROJECT_ID || '00000000000000000000000000000000',
  chains: [mainnet, bsc, polygon],
  ssr: true,
});
