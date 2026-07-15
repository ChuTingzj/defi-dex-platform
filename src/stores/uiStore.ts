import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Token } from '@/config/chains';
import { DEFAULT_SLIPPAGE_BPS, DEADLINE_MINUTES } from '@/lib/constants';

interface UIStore {
  slippageBps: number;
  transactionDeadline: number;
  selectedTokenIn: Token | null;
  selectedTokenOut: Token | null;
  approveInfinite: boolean;
  setSlippage: (bps: number) => void;
  setTransactionDeadline: (minutes: number) => void;
  setSelectedTokens: (tokenIn: Token | null, tokenOut: Token | null) => void;
  setApproveInfinite: (value: boolean) => void;
}

export const useUIStore = create<UIStore>()(
  persist(
    (set) => ({
      slippageBps: DEFAULT_SLIPPAGE_BPS,
      transactionDeadline: DEADLINE_MINUTES,
      selectedTokenIn: null,
      selectedTokenOut: null,
      approveInfinite: false,
      setSlippage: (bps) => set({ slippageBps: bps }),
      setTransactionDeadline: (minutes) => set({ transactionDeadline: minutes }),
      setSelectedTokens: (tokenIn, tokenOut) =>
        set({ selectedTokenIn: tokenIn, selectedTokenOut: tokenOut }),
      setApproveInfinite: (value) => set({ approveInfinite: value }),
    }),
    { name: 'defi-ui-store' }
  )
);
