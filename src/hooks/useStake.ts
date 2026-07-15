'use client';

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getChainConfig } from '@/config/chains';
import { MASTER_CHEF_ABI, ERC20_ABI } from '@/config/abis';
import { useTransaction } from '@/hooks/useTransaction';
import type { Address } from 'viem';

export function useStake(chainId: number | undefined) {
  const { execute, state, reset } = useTransaction();
  const queryClient = useQueryClient();

  const stake = useCallback(
    async (pid: number, amount: bigint) => {
      const config = chainId ? getChainConfig(chainId) : undefined;
      if (!config) throw new Error('Unsupported chain');

      const hash = await execute(
        {
          address: config.contracts.masterChef,
          abi: MASTER_CHEF_ABI,
          functionName: 'deposit',
          args: [BigInt(pid), amount],
          chainId,
        },
        'stake'
      );

      await queryClient.invalidateQueries({ queryKey: ['farm'] });
      return hash;
    },
    [chainId, execute, queryClient]
  );

  const withdraw = useCallback(
    async (pid: number, amount: bigint) => {
      const config = chainId ? getChainConfig(chainId) : undefined;
      if (!config) throw new Error('Unsupported chain');

      const hash = await execute(
        {
          address: config.contracts.masterChef,
          abi: MASTER_CHEF_ABI,
          functionName: 'withdraw',
          args: [BigInt(pid), amount],
          chainId,
        },
        'withdraw'
      );

      await queryClient.invalidateQueries({ queryKey: ['farm'] });
      return hash;
    },
    [chainId, execute, queryClient]
  );

  const approveStakingToken = useCallback(
    async (tokenAddress: Address, amount: bigint) => {
      const config = chainId ? getChainConfig(chainId) : undefined;
      if (!config) throw new Error('Unsupported chain');

      return execute(
        {
          address: tokenAddress,
          abi: ERC20_ABI,
          functionName: 'approve',
          args: [config.contracts.masterChef, amount],
          chainId,
        },
        'approve'
      );
    },
    [chainId, execute]
  );

  return { stake, withdraw, approveStakingToken, state, reset };
}
