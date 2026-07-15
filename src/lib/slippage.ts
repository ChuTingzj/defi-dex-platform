import { applySlippage } from './bigint';

export function computeAmountOutMin(amountOut: bigint, slippageBps: number): bigint {
  return applySlippage(amountOut, slippageBps);
}

export function computeAmountMin(amount: bigint, slippageBps: number): bigint {
  return applySlippage(amount, slippageBps);
}
