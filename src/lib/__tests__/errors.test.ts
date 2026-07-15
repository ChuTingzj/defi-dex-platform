import { describe, it, expect } from 'vitest';
import { UserRejectedRequestError } from 'viem';
import { parseContractError } from '@/lib/errors';

describe('errors', () => {
  it('maps user rejected error', () => {
    const error = new UserRejectedRequestError(new Error('User rejected'));
    const result = parseContractError(error);
    expect(result.code).toBe('USER_REJECTED');
    expect(result.message).toBe('您已取消交易签名');
  });

  it('maps unknown errors', () => {
    const result = parseContractError(new Error('something went wrong'));
    expect(result.code).toBe('UNKNOWN');
    expect(result.message).toBe('交易失败，请稍后重试');
  });

  it('maps insufficient funds', () => {
    const result = parseContractError(new Error('insufficient funds for gas'));
    expect(result.code).toBe('INSUFFICIENT_FUNDS');
  });
});
