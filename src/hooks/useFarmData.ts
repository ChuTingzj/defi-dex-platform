'use client';

import { useMemo } from 'react';
import { useReadContract, useReadContracts } from 'wagmi';
import { getChainConfig } from '@/config/chains';
import { MASTER_CHEF_ABI } from '@/config/abis';
import type { Address } from 'viem';

export interface FarmPoolInfo {
  pid: number;
  stakingToken: Address;
  allocPoint: bigint;
  totalStaked: bigint;
  accRewardPerShare: bigint;
  lastRewardBlock: bigint;
}

export function useFarmPoolCount(chainId: number | undefined) {
  const config = chainId ? getChainConfig(chainId) : undefined;
  const masterChef = config?.contracts.masterChef;

  const { data, isLoading, refetch } = useReadContract({
    address: masterChef,
    abi: MASTER_CHEF_ABI,
    functionName: 'poolLength',
    chainId,
    query: {
      enabled: !!masterChef && masterChef !== '0x0000000000000000000000000000000000000000',
    },
  });

  return { poolCount: data ? Number(data) : 0, isLoading, refetch };
}

export function useFarmData(chainId: number | undefined, userAddress: Address | undefined) {
  const config = chainId ? getChainConfig(chainId) : undefined;
  const masterChef = config?.contracts.masterChef;
  const { poolCount } = useFarmPoolCount(chainId);

  const poolContracts = useMemo(() => {
    if (!masterChef || poolCount === 0) return [];
    return Array.from({ length: poolCount }, (_, pid) => ({
      address: masterChef,
      abi: MASTER_CHEF_ABI,
      functionName: 'poolInfo' as const,
      args: [BigInt(pid)] as const,
      chainId,
    }));
  }, [masterChef, poolCount, chainId]);

  const pendingContracts = useMemo(() => {
    if (!masterChef || !userAddress || poolCount === 0) return [];
    return Array.from({ length: poolCount }, (_, pid) => ({
      address: masterChef,
      abi: MASTER_CHEF_ABI,
      functionName: 'pendingReward' as const,
      args: [BigInt(pid), userAddress] as const,
      chainId,
    }));
  }, [masterChef, userAddress, poolCount, chainId]);

  const { data: poolData, isLoading: poolsLoading, refetch: refetchPools } = useReadContracts({
    contracts: poolContracts,
    query: { enabled: poolContracts.length > 0 },
  });

  const { data: pendingData, isLoading: pendingLoading, refetch: refetchPending } =
    useReadContracts({
      contracts: pendingContracts,
      query: { enabled: pendingContracts.length > 0 && !!userAddress },
    });

  const { data: rewardPerBlock } = useReadContract({
    address: masterChef,
    abi: MASTER_CHEF_ABI,
    functionName: 'rewardPerBlock',
    chainId,
    query: {
      enabled: !!masterChef && masterChef !== '0x0000000000000000000000000000000000000000',
    },
  });

  const { data: totalAllocPoint } = useReadContract({
    address: masterChef,
    abi: MASTER_CHEF_ABI,
    functionName: 'totalAllocPoint',
    chainId,
    query: {
      enabled: !!masterChef && masterChef !== '0x0000000000000000000000000000000000000000',
    },
  });

  const pools: (FarmPoolInfo & { pendingReward: bigint })[] = useMemo(() => {
    if (!poolData) return [];
    return poolData.map((result, pid) => {
      const info = result.result as
        | [Address, bigint, bigint, bigint, bigint]
        | undefined;
      const pending = (pendingData?.[pid]?.result as bigint | undefined) ?? 0n;
      return {
        pid,
        stakingToken: info?.[0] ?? ('0x0' as Address),
        allocPoint: info?.[1] ?? 0n,
        lastRewardBlock: info?.[2] ?? 0n,
        accRewardPerShare: info?.[3] ?? 0n,
        totalStaked: info?.[4] ?? 0n,
        pendingReward: pending,
      };
    });
  }, [poolData, pendingData]);

  const refetch = async () => {
    await refetchPools();
    await refetchPending();
  };

  return {
    pools,
    rewardPerBlock: rewardPerBlock as bigint | undefined,
    totalAllocPoint: totalAllocPoint as bigint | undefined,
    isLoading: poolsLoading || pendingLoading,
    refetch,
    isConfigured:
      !!masterChef && masterChef !== '0x0000000000000000000000000000000000000000',
  };
}
