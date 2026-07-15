import type { Address } from 'viem';

export interface Token {
  chainId: number;
  address: Address;
  name: string;
  symbol: string;
  decimals: number;
  logoURI?: string;
}

export interface ChainConfig {
  chainId: number;
  name: string;
  nativeCurrency: { name: string; symbol: string; decimals: number };
  rpcUrls: string[];
  contracts: {
    router: Address;
    factory: Address;
    wrappedNative: Address;
    multicall3: Address;
    masterChef: Address;
  };
  subgraph: {
    dex: string;
    staking: string;
  };
  explorer: string;
}

const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11' as Address;

function getStakingAddress(chainId: number): Address {
  const envKey = `NEXT_PUBLIC_STAKING_ADDRESS_${chainId}` as keyof NodeJS.ProcessEnv;
  const addr = process.env[envKey];
  return (addr || '0x0000000000000000000000000000000000000000') as Address;
}

function getStakingSubgraph(chainId: number): string {
  const envKey = `NEXT_PUBLIC_STAKING_SUBGRAPH_URL_${chainId}` as keyof NodeJS.ProcessEnv;
  return process.env[envKey] || '';
}

export const SUPPORTED_CHAIN_IDS = [1, 56, 137] as const;
export type SupportedChainId = (typeof SUPPORTED_CHAIN_IDS)[number];

export const chainConfigs: Record<SupportedChainId, ChainConfig> = {
  1: {
    chainId: 1,
    name: 'Ethereum',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: [
      process.env.NEXT_PUBLIC_ALCHEMY_KEY_ETH
        ? `https://eth-mainnet.g.alchemy.com/v2/${process.env.NEXT_PUBLIC_ALCHEMY_KEY_ETH}`
        : 'https://rpc.ankr.com/eth',
      'https://rpc.ankr.com/eth',
    ],
    contracts: {
      router: '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D',
      factory: '0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f',
      wrappedNative: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
      multicall3: MULTICALL3,
      masterChef: getStakingAddress(1),
    },
    subgraph: {
      dex: 'https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v2',
      staking: getStakingSubgraph(1),
    },
    explorer: 'https://etherscan.io',
  },
  56: {
    chainId: 56,
    name: 'BSC',
    nativeCurrency: { name: 'BNB', symbol: 'BNB', decimals: 18 },
    rpcUrls: [
      process.env.NEXT_PUBLIC_ALCHEMY_KEY_BSC
        ? `https://bnb-mainnet.g.alchemy.com/v2/${process.env.NEXT_PUBLIC_ALCHEMY_KEY_BSC}`
        : 'https://bsc-dataseed.binance.org',
      'https://bsc-dataseed.binance.org',
    ],
    contracts: {
      router: '0x10ED43C718714eb63d5aA57B78B54704E256024E',
      factory: '0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73',
      wrappedNative: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
      multicall3: MULTICALL3,
      masterChef: getStakingAddress(56),
    },
    subgraph: {
      dex: 'https://api.thegraph.com/subgraphs/name/pancakeswap/exchange-v2-bsc',
      staking: getStakingSubgraph(56),
    },
    explorer: 'https://bscscan.com',
  },
  137: {
    chainId: 137,
    name: 'Polygon',
    nativeCurrency: { name: 'MATIC', symbol: 'MATIC', decimals: 18 },
    rpcUrls: [
      process.env.NEXT_PUBLIC_ALCHEMY_KEY_POLYGON
        ? `https://polygon-mainnet.g.alchemy.com/v2/${process.env.NEXT_PUBLIC_ALCHEMY_KEY_POLYGON}`
        : 'https://polygon-rpc.com',
      'https://polygon-rpc.com',
    ],
    contracts: {
      router: '0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff',
      factory: '0x5757371414417b8C6CAad45bAeF941aBc7d3Ab32',
      wrappedNative: '0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270',
      multicall3: MULTICALL3,
      masterChef: getStakingAddress(137),
    },
    subgraph: {
      dex: 'https://api.thegraph.com/subgraphs/name/sameepsi/quickswap06',
      staking: getStakingSubgraph(137),
    },
    explorer: 'https://polygonscan.com',
  },
};

export function getChainConfig(chainId: number): ChainConfig | undefined {
  return chainConfigs[chainId as SupportedChainId];
}

export function isSupportedChain(chainId: number): chainId is SupportedChainId {
  return SUPPORTED_CHAIN_IDS.includes(chainId as SupportedChainId);
}
