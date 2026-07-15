import { GraphQLClient } from 'graphql-request';
import { getChainConfig } from '@/config/chains';

export function getDexClient(chainId: number): GraphQLClient | null {
  const config = getChainConfig(chainId);
  if (!config?.subgraph.dex) return null;
  return new GraphQLClient(config.subgraph.dex);
}

export function getStakingClient(chainId: number): GraphQLClient | null {
  const config = getChainConfig(chainId);
  if (!config?.subgraph.staking) return null;
  return new GraphQLClient(config.subgraph.staking);
}

export const RECENT_SWAPS_QUERY = `
  query RecentSwaps($first: Int = 20) {
    swaps(
      orderBy: timestamp
      orderDirection: desc
      first: $first
    ) {
      id
      transaction { id timestamp }
      pair { token0 { symbol } token1 { symbol } }
      amount0In
      amount1In
      amount0Out
      amount1Out
      amountUSD
    }
  }
`;

export const POOL_APR_HISTORY_QUERY = `
  query PoolAprHistory($poolId: ID!, $days: Int = 30) {
    dailyPoolStats(
      where: { pool: $poolId }
      orderBy: date
      orderDirection: desc
      first: $days
    ) {
      date
      tvl
      apr
      dailyRewards
    }
  }
`;

export const USER_STAKING_HISTORY_QUERY = `
  query UserStakingHistory($user: ID!, $first: Int = 20) {
    harvests(
      where: { user: $user }
      orderBy: timestamp
      orderDirection: desc
      first: $first
    ) {
      id
      amount
      timestamp
      txHash
      pool { pid stakingToken { symbol decimals } }
    }
  }
`;
