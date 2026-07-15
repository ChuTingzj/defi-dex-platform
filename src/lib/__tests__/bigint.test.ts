import { describe, it, expect } from 'vitest';
import { toBigInt, toDisplay, applySlippage } from '@/lib/bigint';

describe('bigint', () => {
  it('parses valid amounts', () => {
    expect(toBigInt('1.5', 18)).toBe(1500000000000000000n);
    expect(toBigInt('100', 6)).toBe(100000000n);
  });

  it('rejects invalid input', () => {
    expect(() => toBigInt('abc', 18)).toThrow('Invalid amount input');
    expect(() => toBigInt('', 18)).toThrow('Invalid amount input');
  });

  it('formats for display', () => {
    expect(toDisplay(1500000000000000000n, 18)).toBe('1.5');
    expect(toDisplay(100000000n, 6)).toBe('100');
  });

  it('applies slippage', () => {
    const amount = 10000n;
    expect(applySlippage(amount, 50)).toBe(9950n);
    expect(applySlippage(amount, 100)).toBe(9900n);
  });
});
