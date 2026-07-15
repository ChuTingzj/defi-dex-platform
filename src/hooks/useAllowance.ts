'use client';

import { useReadContract } from 'wagmi';
import { ERC20_ABI } from '@/config/abis';
import type { Address } from 'viem';

export function useAllowance(
  chainId: number | undefined,
  tokenAddress: Address | undefined,
  owner: Address | undefined,
  spender: Address | undefined
) {
  const { data, isLoading, refetch } = useReadContract({
    address: tokenAddress,
    abi: ERC20_ABI,
    functionName: 'allowance',
    args: owner && spender ? [owner, spender] : undefined,
    chainId,
    query: {
      enabled: !!tokenAddress && !!owner && !!spender,
    },
  });

  return {
    allowance: data as bigint | undefined,
    isLoading,
    refetch,
    needsApproval: (amount: bigint) => {
      if (data === undefined) return true;
      return (data as bigint) < amount;
    },
  };
}

export function useTokenBalance(
  chainId: number | undefined,
  tokenAddress: Address | undefined,
  account: Address | undefined
) {
  const { data, isLoading, refetch } = useReadContract({
    address: tokenAddress,
    abi: ERC20_ABI,
    functionName: 'balanceOf',
    args: account ? [account] : undefined,
    chainId,
    query: {
      enabled: !!tokenAddress && !!account,
      refetchInterval: 10_000,
    },
  });

  return { balance: data as bigint | undefined, isLoading, refetch };
}
