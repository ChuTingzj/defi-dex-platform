import { parseUnits, formatUnits } from 'viem';

export function toBigInt(value: string, decimals: number): bigint {
  if (!/^\d*\.?\d*$/.test(value) || value === '' || value === '.') {
    throw new Error('Invalid amount input');
  }
  return parseUnits(value, decimals);
}

export function toDisplay(value: bigint, decimals: number, maxDecimals = 6): string {
  const formatted = formatUnits(value, decimals);
  const parts = formatted.split('.');
  const int = parts[0] ?? '0';
  const frac = parts[1]?.slice(0, maxDecimals) ?? '';
  return frac ? `${int}.${frac}` : int;
}

export function applySlippage(amount: bigint, slippageBps: number): bigint {
  return (amount * BigInt(10000 - slippageBps)) / 10000n;
}

export function formatWithCommas(value: string): string {
  const [int, frac] = value.split('.');
  const formatted = int?.replace(/\B(?=(\d{3})+(?!\d))/g, ',') ?? '0';
  return frac ? `${formatted}.${frac}` : formatted;
}
