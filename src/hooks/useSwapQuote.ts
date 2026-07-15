'use client';

import { useMemo } from 'react';
import { useReadContract } from 'wagmi';
import { getChainConfig } from '@/config/chains';
import { UNISWAP_V2_ROUTER_ABI } from '@/config/abis';
import type { Address } from 'viem';
import type { Token } from '@/config/chains';

function buildSwapPath(
  tokenIn: Token,
  tokenOut: Token,
  wrappedNative: Address
): Address[] {
  if (tokenIn.address.toLowerCase() === tokenOut.address.toLowerCase()) {
    return [tokenIn.address];
  }
  const isInNative = tokenIn.symbol.startsWith('W');
  const isOutNative = tokenOut.symbol.startsWith('W');

  if (
    tokenIn.address.toLowerCase() === wrappedNative.toLowerCase() ||
    tokenOut.address.toLowerCase() === wrappedNative.toLowerCase()
  ) {
    return [tokenIn.address, tokenOut.address];
  }

  if (!isInNative && !isOutNative) {
    return [tokenIn.address, wrappedNative, tokenOut.address];
  }

  return [tokenIn.address, tokenOut.address];
}

export function useSwapQuote(
  chainId: number | undefined,
  tokenIn: Token | null,
  tokenOut: Token | null,
  amountIn: bigint | undefined
) {
  const config = chainId ? getChainConfig(chainId) : undefined;

  const path = useMemo(() => {
    if (!tokenIn || !tokenOut || !config) return undefined;
    return buildSwapPath(tokenIn, tokenOut, config.contracts.wrappedNative);
  }, [tokenIn, tokenOut, config]);

  const { data, isLoading, isError, refetch } = useReadContract({
    address: config?.contracts.router,
    abi: UNISWAP_V2_ROUTER_ABI,
    functionName: 'getAmountsOut',
    args: amountIn && path ? [amountIn, path] : undefined,
    chainId,
    query: {
      enabled: !!amountIn && amountIn > 0n && !!path && path.length >= 2,
      refetchInterval: 12_000,
    },
  });

  const amountOut = data ? (data as bigint[])[(data as bigint[]).length - 1] : undefined;

  return {
    amountOut,
    path,
    isLoading,
    isError,
    refetch,
  };
}
