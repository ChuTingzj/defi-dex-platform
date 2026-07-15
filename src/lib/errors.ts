import { UserRejectedRequestError, ContractFunctionRevertedError } from 'viem';

export interface AppError {
  code: string;
  message: string;
  originalError?: unknown;
}

export function parseContractError(error: unknown): AppError {
  if (error instanceof UserRejectedRequestError) {
    return { code: 'USER_REJECTED', message: '您已取消交易签名', originalError: error };
  }

  if (error instanceof ContractFunctionRevertedError) {
    const reason = error.reason ?? error.shortMessage ?? '';
    if (reason.includes('INSUFFICIENT_OUTPUT_AMOUNT')) {
      return {
        code: 'INSUFFICIENT_OUTPUT',
        message: '交易可能失败，请调高滑点或检查流动性',
        originalError: error,
      };
    }
    if (reason.includes('INSUFFICIENT_LIQUIDITY')) {
      return {
        code: 'INSUFFICIENT_LIQUIDITY',
        message: '流动性不足，请减少交易金额',
        originalError: error,
      };
    }
    if (reason.includes('TRANSFER_FROM_FAILED')) {
      return {
        code: 'TRANSFER_FAILED',
        message: '授权额度不足，请先 Approve',
        originalError: error,
      };
    }
    if (reason.includes('EXPIRED')) {
      return { code: 'EXPIRED', message: '交易已过期，请重新发起', originalError: error };
    }
  }

  const err = error as { code?: number; message?: string; name?: string };
  if (err.code === 4001 || err.name === 'UserRejectedRequestError') {
    return { code: 'USER_REJECTED', message: '您已取消交易签名', originalError: error };
  }
  if (err.message?.includes('insufficient funds')) {
    return { code: 'INSUFFICIENT_FUNDS', message: 'Gas 费不足，请确保有足够的原生代币', originalError: error };
  }
  if (err.message?.includes('timeout') || err.message?.includes('Timeout')) {
    return { code: 'TIMEOUT', message: '网络连接超时，请稍后重试', originalError: error };
  }

  return { code: 'UNKNOWN', message: '交易失败，请稍后重试', originalError: error };
}
