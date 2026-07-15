'use client';

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getChainConfig } from '@/config/chains';
import { MASTER_CHEF_ABI } from '@/config/abis';
import { useTransaction } from '@/hooks/useTransaction';

export function useHarvest(chainId: number | undefined) {
  const { execute, state, reset } = useTransaction();
  const queryClient = useQueryClient();

  const harvest = useCallback(
    async (pid: number) => {
      const config = chainId ? getChainConfig(chainId) : undefined;
      if (!config) throw new Error('Unsupported chain');

      // Optimistic update: zero out pending reward in cache
      queryClient.setQueryData(['pendingReward', chainId, pid], 0n);

      try {
        const hash = await execute(
          {
            address: config.contracts.masterChef,
            abi: MASTER_CHEF_ABI,
            functionName: 'harvest',
            args: [BigInt(pid)],
            chainId,
          },
          'harvest'
        );
        await queryClient.invalidateQueries({ queryKey: ['farm'] });
        return hash;
      } catch (error) {
        await queryClient.invalidateQueries({ queryKey: ['farm'] });
        throw error;
      }
    },
    [chainId, execute, queryClient]
  );

  return { harvest, state, reset };
}
