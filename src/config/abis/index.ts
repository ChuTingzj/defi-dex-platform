import type { Abi } from 'viem';
import erc20Json from './erc20.json';
import routerJson from './uniswapV2Router.json';
import pairJson from './uniswapV2Pair.json';
import masterChefJson from './masterChef.json';

export const ERC20_ABI = erc20Json as Abi;
export const UNISWAP_V2_ROUTER_ABI = routerJson as Abi;
export const UNISWAP_V2_PAIR_ABI = pairJson as Abi;
export const UNISWAP_V2_FACTORY_ABI = [
  {
    inputs: [
      { internalType: 'address', name: 'tokenA', type: 'address' },
      { internalType: 'address', name: 'tokenB', type: 'address' },
    ],
    name: 'getPair',
    outputs: [{ internalType: 'address', name: 'pair', type: 'address' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const satisfies Abi;
export const MASTER_CHEF_ABI = masterChefJson as Abi;
