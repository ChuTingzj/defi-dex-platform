'use client';

import { useReadContract, useReadContracts } from 'wagmi';
import { getChainConfig } from '@/config/chains';
import { UNISWAP_V2_FACTORY_ABI, UNISWAP_V2_PAIR_ABI, ERC20_ABI } from '@/config/abis';
import type { Address } from 'viem';

export function usePairAddress(
  chainId: number | undefined,
  tokenA: Address | undefined,
  tokenB: Address | undefined
) {
  const config = chainId ? getChainConfig(chainId) : undefined;

  const { data } = useReadContract({
    address: config?.contracts.factory,
    abi: UNISWAP_V2_FACTORY_ABI,
    functionName: 'getPair',
    args: tokenA && tokenB ? [tokenA, tokenB] : undefined,
    chainId,
    query: { enabled: !!config && !!tokenA && !!tokenB },
  });

  const pair = data as Address | undefined;
  return pair && pair !== '0x0000000000000000000000000000000000000000'
    ? pair
    : undefined;
}

export function usePoolReserves(
  chainId: number | undefined,
  pairAddress: Address | undefined
) {
  const { data, refetch, isLoading } = useReadContracts({
    contracts: [
      {
        address: pairAddress,
        abi: UNISWAP_V2_PAIR_ABI,
        functionName: 'getReserves',
        chainId,
      },
      {
        address: pairAddress,
        abi: UNISWAP_V2_PAIR_ABI,
        functionName: 'totalSupply',
        chainId,
      },
      {
        address: pairAddress,
        abi: UNISWAP_V2_PAIR_ABI,
        functionName: 'token0',
        chainId,
      },
      {
        address: pairAddress,
        abi: UNISWAP_V2_PAIR_ABI,
        functionName: 'token1',
        chainId,
      },
    ],
    query: { enabled: !!pairAddress && !!chainId },
  });

  const reserves = data?.[0]?.result as [bigint, bigint, number] | undefined;
  const totalSupply = data?.[1]?.result as bigint | undefined;
  const token0 = data?.[2]?.result as Address | undefined;
  const token1 = data?.[3]?.result as Address | undefined;

  return { reserves, totalSupply, token0, token1, refetch, isLoading };
}

export function useLpBalance(
  chainId: number | undefined,
  pairAddress: Address | undefined,
  account: Address | undefined
) {
  const { data, refetch, isLoading } = useReadContract({
    address: pairAddress,
    abi: ERC20_ABI,
    functionName: 'balanceOf',
    args: account ? [account] : undefined,
    chainId,
    query: { enabled: !!pairAddress && !!account },
  });

  return { lpBalance: data as bigint | undefined, refetch, isLoading };
}

export function useUserPoolShare(
  chainId: number | undefined,
  pairAddress: Address | undefined,
  account: Address | undefined
) {
  const { lpBalance } = useLpBalance(chainId, pairAddress, account);
  const { reserves, totalSupply, token0, token1 } = usePoolReserves(chainId, pairAddress);

  if (!lpBalance || !totalSupply || totalSupply === 0n || !reserves) {
    return { share: 0n, amount0: 0n, amount1: 0n, token0, token1 };
  }

  const share = (lpBalance * 10000n) / totalSupply;
  const amount0 = (reserves[0] * lpBalance) / totalSupply;
  const amount1 = (reserves[1] * lpBalance) / totalSupply;

  return { share, amount0, amount1, token0, token1, lpBalance };
}
