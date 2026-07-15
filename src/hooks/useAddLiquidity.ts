'use client';

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getChainConfig } from '@/config/chains';
import { UNISWAP_V2_ROUTER_ABI } from '@/config/abis';
import { computeAmountMin } from '@/lib/slippage';
import { DEADLINE_MINUTES } from '@/lib/constants';
import { useTransaction } from '@/hooks/useTransaction';
import type { Address } from 'viem';
import type { Token } from '@/config/chains';

export function useAddLiquidity() {
  const { execute, state, reset } = useTransaction();
  const queryClient = useQueryClient();

  const addLiquidity = useCallback(
    async ({
      chainId,
      tokenA,
      tokenB,
      amountADesired,
      amountBDesired,
      to,
      slippageBps,
    }: {
      chainId: number;
      tokenA: Token;
      tokenB: Token;
      amountADesired: bigint;
      amountBDesired: bigint;
      to: Address;
      slippageBps: number;
    }) => {
      const config = getChainConfig(chainId);
      if (!config) throw new Error('Unsupported chain');

      const amountAMin = computeAmountMin(amountADesired, slippageBps);
      const amountBMin = computeAmountMin(amountBDesired, slippageBps);
      const deadline = BigInt(Math.floor(Date.now() / 1000) + DEADLINE_MINUTES * 60);

      const hash = await execute(
        {
          address: config.contracts.router,
          abi: UNISWAP_V2_ROUTER_ABI,
          functionName: 'addLiquidity',
          args: [
            tokenA.address,
            tokenB.address,
            amountADesired,
            amountBDesired,
            amountAMin,
            amountBMin,
            to,
            deadline,
          ],
          chainId,
        },
        'addLiquidity'
      );

      await queryClient.invalidateQueries({ queryKey: ['balance'] });
      return hash;
    },
    [execute, queryClient]
  );

  return { addLiquidity, state, reset };
}

export function useRemoveLiquidity() {
  const { execute, state, reset } = useTransaction();
  const queryClient = useQueryClient();

  const removeLiquidity = useCallback(
    async ({
      chainId,
      tokenA,
      tokenB,
      liquidity,
      to,
    }: {
      chainId: number;
      tokenA: Address;
      tokenB: Address;
      liquidity: bigint;
      to: Address;
    }) => {
      const config = getChainConfig(chainId);
      if (!config) throw new Error('Unsupported chain');

      const deadline = BigInt(Math.floor(Date.now() / 1000) + DEADLINE_MINUTES * 60);

      const hash = await execute(
        {
          address: config.contracts.router,
          abi: UNISWAP_V2_ROUTER_ABI,
          functionName: 'removeLiquidity',
          args: [tokenA, tokenB, liquidity, 0n, 0n, to, deadline],
          chainId,
        },
        'removeLiquidity'
      );

      await queryClient.invalidateQueries({ queryKey: ['balance'] });
      return hash;
    },
    [execute, queryClient]
  );

  return { removeLiquidity, state, reset };
}
