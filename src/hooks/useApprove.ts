'use client';

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getChainConfig } from '@/config/chains';
import { ERC20_ABI } from '@/config/abis';
import { MAX_UINT256 } from '@/lib/constants';
import { useTransaction } from '@/hooks/useTransaction';
import type { Address } from 'viem';

export function useApprove(
  chainId: number | undefined,
  tokenAddress: Address | undefined,
  amount: bigint | undefined,
  infinite = false
) {
  const { execute, state, reset } = useTransaction();
  const queryClient = useQueryClient();
  const config = chainId ? getChainConfig(chainId) : undefined;

  const approve = useCallback(async () => {
    if (!tokenAddress || !config || !amount) return;
    const approveAmount = infinite ? MAX_UINT256 : amount;
    const hash = await execute(
      {
        address: tokenAddress,
        abi: ERC20_ABI,
        functionName: 'approve',
        args: [config.contracts.router, approveAmount],
        chainId,
      },
      'approve'
    );
    await queryClient.invalidateQueries({ queryKey: ['allowance'] });
    return hash;
  }, [tokenAddress, config, amount, infinite, execute, chainId, queryClient]);

  return { approve, state, reset };
}
