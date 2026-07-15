'use client';

import { useEffect, useCallback, useState } from 'react';
import { useWriteContract, useWaitForTransactionReceipt } from 'wagmi';
import type { Address, Abi } from 'viem';
import { parseContractError, type AppError } from '@/lib/errors';

export enum TxStatus {
  Idle = 'idle',
  SignPending = 'sign_pending',
  Simulating = 'simulating',
  Broadcasted = 'broadcasted',
  Mining = 'mining',
  Success = 'success',
  Reverted = 'reverted',
}

export interface TransactionState {
  status: TxStatus;
  hash?: Address;
  error?: AppError;
  action?: string;
}

interface WriteParams {
  address: Address;
  abi: Abi;
  functionName: string;
  args?: readonly unknown[];
  value?: bigint;
  chainId?: number;
}

export function useTransaction() {
  const [state, setState] = useState<TransactionState>({ status: TxStatus.Idle });
  const [txHash, setTxHash] = useState<Address | undefined>();
  const { writeContractAsync } = useWriteContract();

  const { isLoading: isMining, isSuccess, isError } = useWaitForTransactionReceipt({
    hash: txHash,
  });

  useEffect(() => {
    if (state.status === TxStatus.Broadcasted && isMining) {
      setState((prev) => ({ ...prev, status: TxStatus.Mining }));
    }
  }, [state.status, isMining]);

  useEffect(() => {
    if (state.status === TxStatus.Mining && isSuccess) {
      setState((prev) => ({ ...prev, status: TxStatus.Success }));
    }
  }, [state.status, isSuccess]);

  useEffect(() => {
    if (state.status === TxStatus.Mining && isError) {
      setState((prev) => ({
        ...prev,
        status: TxStatus.Reverted,
        error: { code: 'REVERTED', message: '交易失败，请稍后重试' },
      }));
    }
  }, [state.status, isError]);

  const reset = useCallback(() => {
    setState({ status: TxStatus.Idle });
    setTxHash(undefined);
  }, []);

  const execute = useCallback(
    async (params: WriteParams, action?: string) => {
      try {
        setState({ status: TxStatus.SignPending, action });
        const hash = await writeContractAsync({
          address: params.address,
          abi: params.abi,
          functionName: params.functionName,
          args: params.args,
          value: params.value,
          chainId: params.chainId,
        });
        setTxHash(hash);
        setState({ status: TxStatus.Broadcasted, hash, action });
        return hash;
      } catch (error) {
        const appError = parseContractError(error);
        setState({ status: TxStatus.Reverted, error: appError, action });
        throw appError;
      }
    },
    [writeContractAsync]
  );

  return { state, execute, reset, txHash };
}
