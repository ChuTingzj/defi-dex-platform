import type { Token } from '@/config/chains';
import type { SupportedChainId } from '@/config/chains';
import tokens1 from './1.json';
import tokens56 from './56.json';
import tokens137 from './137.json';

const tokenLists: Record<SupportedChainId, Token[]> = {
  1: tokens1.tokens as Token[],
  56: tokens56.tokens as Token[],
  137: tokens137.tokens as Token[],
};

export function getTokensForChain(chainId: number): Token[] {
  return tokenLists[chainId as SupportedChainId] ?? [];
}

export function findToken(chainId: number, address: string): Token | undefined {
  const tokens = getTokensForChain(chainId);
  return tokens.find((t) => t.address.toLowerCase() === address.toLowerCase());
}
