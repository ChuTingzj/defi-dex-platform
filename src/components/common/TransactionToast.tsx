'use client';

import { TxStatus, type TransactionState } from '@/hooks/useTransaction';
import { getExplorerTxUrl } from '@/lib/explorer';
import { useChainId } from 'wagmi';

interface TransactionToastProps {
  state: TransactionState;
  onDismiss: () => void;
}

export function TransactionToast({ state, onDismiss }: TransactionToastProps) {
  const chainId = useChainId();

  if (state.status === TxStatus.Idle) return null;

  const messages: Record<TxStatus, string> = {
    [TxStatus.Idle]: '',
    [TxStatus.SignPending]: '请在钱包中确认签名...',
    [TxStatus.Simulating]: '模拟交易中...',
    [TxStatus.Broadcasted]: '交易已提交',
    [TxStatus.Mining]: '等待区块确认...',
    [TxStatus.Success]: '交易成功！',
    [TxStatus.Reverted]: state.error?.message ?? '交易失败',
  };

  const isError = state.status === TxStatus.Reverted;
  const isSuccess = state.status === TxStatus.Success;

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-sm">
      <div
        className={`rounded-xl border p-4 shadow-lg ${
          isError
            ? 'border-red-500/50 bg-red-950'
            : isSuccess
              ? 'border-green-500/50 bg-green-950'
              : 'border-slate-600 bg-slate-800'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm font-medium">{messages[state.status]}</p>
          <button
            type="button"
            onClick={onDismiss}
            className="text-slate-400 hover:text-white text-xs"
          >
            ✕
          </button>
        </div>
        {state.hash && (
          <a
            href={getExplorerTxUrl(chainId, state.hash)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 block text-xs text-primary-500 hover:underline truncate"
          >
            查看交易 →
          </a>
        )}
      </div>
    </div>
  );
}
