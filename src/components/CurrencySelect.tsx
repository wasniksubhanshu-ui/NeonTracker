import React, { useMemo } from 'react';
import { getAllCurrencyOptions, POPULAR_CURRENCIES, type CurrencyCode } from '../types/finance';

interface CurrencySelectProps {
  id: string;
  value: CurrencyCode;
  onChange: (code: CurrencyCode) => void;
  compact?: boolean;
  ariaLabel?: string;
  className?: string;
}

export const CurrencySelect: React.FC<CurrencySelectProps> = ({
  id,
  value,
  onChange,
  compact = false,
  ariaLabel = 'Select currency',
  className = '',
}) => {
  const { popularOptions, otherOptions } = useMemo(() => {
    const all = getAllCurrencyOptions();
    const byCode = new Map(all.map((opt) => [opt.code, opt]));
    const popular = POPULAR_CURRENCIES.map((code) => byCode.get(code)).filter(
      (x): x is NonNullable<typeof x> => Boolean(x)
    );
    const popularSet = new Set<string>(POPULAR_CURRENCIES);
    const others = all.filter((opt) => !popularSet.has(opt.code));
    return { popularOptions: popular, otherOptions: others };
  }, []);

  const formatLabel = (code: string, symbol: string, name: string) => {
    if (compact) {
      return symbol !== code ? `${code} (${symbol})` : code;
    }
    return symbol !== code ? `${code} (${symbol}) — ${name}` : `${code} — ${name}`;
  };

  return (
    <select
      id={id}
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={
        className ||
        'w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600'
      }
    >
      <optgroup label="Popular Currencies">
        {popularOptions.map((opt) => (
          <option key={`pop-${opt.code}`} value={opt.code}>
            {formatLabel(opt.code, opt.symbol, opt.name)}
          </option>
        ))}
      </optgroup>
      <optgroup label="All World Currencies (A–Z)">
        {otherOptions.map((opt) => (
          <option key={opt.code} value={opt.code}>
            {formatLabel(opt.code, opt.symbol, opt.name)}
          </option>
        ))}
      </optgroup>
    </select>
  );
};
