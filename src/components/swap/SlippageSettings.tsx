'use client';

import { useState } from 'react';
import { SLIPPAGE_PRESETS } from '@/lib/constants';
import { useUIStore } from '@/stores/uiStore';

export function SlippageSettings() {
  const { slippageBps, setSlippage, approveInfinite, setApproveInfinite } = useUIStore();
  const [custom, setCustom] = useState('');
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="text-xs text-slate-400 hover:text-white"
      >
        滑点: {(slippageBps / 100).toFixed(1)}% ⚙
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 z-50 w-64 rounded-xl bg-slate-800 border border-slate-700 p-4 shadow-xl">
          <p className="text-sm font-medium mb-3">滑点容忍度</p>
          <div className="flex gap-2 mb-3">
            {SLIPPAGE_PRESETS.map((bps) => (
              <button
                key={bps}
                type="button"
                onClick={() => {
                  setSlippage(bps);
                  setCustom('');
                }}
                className={`flex-1 rounded-lg py-1.5 text-xs font-medium ${
                  slippageBps === bps
                    ? 'bg-primary-600 text-white'
                    : 'bg-slate-700 hover:bg-slate-600'
                }`}
              >
                {(bps / 100).toFixed(1)}%
              </button>
            ))}
          </div>
          <input
            type="text"
            value={custom}
            onChange={(e) => {
              setCustom(e.target.value);
              const val = parseFloat(e.target.value);
              if (!isNaN(val) && val > 0 && val <= 50) {
                setSlippage(Math.round(val * 100));
              }
            }}
            placeholder="自定义 %"
            className="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm outline-none mb-3"
          />
          <label className="flex items-center gap-2 text-xs text-slate-400">
            <input
              type="checkbox"
              checked={approveInfinite}
              onChange={(e) => setApproveInfinite(e.target.checked)}
              className="rounded"
            />
            无限授权 (Approve Max)
          </label>
        </div>
      )}
    </div>
  );
}
