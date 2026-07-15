import { getChainConfig } from '@/config/chains';

export function getExplorerTxUrl(chainId: number, txHash: string): string {
  const config = getChainConfig(chainId);
  const base = config?.explorer ?? 'https://etherscan.io';
  return `${base}/tx/${txHash}`;
}

export function getExplorerAddressUrl(chainId: number, address: string): string {
  const config = getChainConfig(chainId);
  const base = config?.explorer ?? 'https://etherscan.io';
  return `${base}/address/${address}`;
}
