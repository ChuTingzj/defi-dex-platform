'use client';

interface TokenAmountInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  symbol?: string;
  balance?: string;
  onMax?: () => void;
  disabled?: boolean;
}

export function TokenAmountInput({
  label,
  value,
  onChange,
  symbol,
  balance,
  onMax,
  disabled,
}: TokenAmountInputProps) {
  return (
    <div className="rounded-xl bg-slate-800/50 border border-slate-700 p-4">
      <div className="flex justify-between items-center mb-2">
        <span className="text-sm text-slate-400">{label}</span>
        {balance !== undefined && (
          <span className="text-xs text-slate-500">
            余额: {balance}
            {onMax && (
              <button
                type="button"
                onClick={onMax}
                className="ml-2 text-primary-500 hover:text-primary-400"
              >
                MAX
              </button>
            )}
          </span>
        )}
      </div>
      <div className="flex items-center gap-3">
        <input
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => {
            const v = e.target.value;
            if (/^\d*\.?\d*$/.test(v)) onChange(v);
          }}
          disabled={disabled}
          placeholder="0.0"
          className="flex-1 bg-transparent text-2xl font-semibold outline-none placeholder:text-slate-600 disabled:opacity-50"
        />
        {symbol && (
          <span className="rounded-lg bg-slate-700 px-3 py-1.5 text-sm font-medium">
            {symbol}
          </span>
        )}
      </div>
    </div>
  );
}
