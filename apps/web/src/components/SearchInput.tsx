import React, { useState, useEffect, useRef, startTransition } from 'react';
import { Search, X } from 'lucide-react';

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  debounceMs?: number;
}

/**
 * Isolated debounced search input so typing updates only this tiny component at 120fps,
 * preventing heavy parent list/table re-renders on every keystroke.
 */
export const SearchInput: React.FC<SearchInputProps> = ({
  value,
  onChange,
  placeholder,
  className = 'relative flex-1',
  inputClassName = 'w-full rounded-xl border border-slate-700 bg-slate-950 pl-10 pr-9 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none',
  debounceMs = 250,
}) => {
  const [localValue, setLocalValue] = useState(value);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastEmittedRef = useRef(value);

  useEffect(() => {
    if (value !== lastEmittedRef.current) {
      lastEmittedRef.current = value;
      setLocalValue(value);
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const commitChange = (next: string) => {
    lastEmittedRef.current = next;
    startTransition(() => {
      onChange(next);
    });
  };

  const handleInputChange = (next: string) => {
    setLocalValue(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (next === '') {
      commitChange('');
      return;
    }
    timerRef.current = setTimeout(() => {
      commitChange(next);
    }, debounceMs);
  };

  const handleClear = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setLocalValue('');
    commitChange('');
  };

  return (
    <div className={className}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        type="text"
        value={localValue}
        onChange={(e) => handleInputChange(e.target.value)}
        placeholder={placeholder}
        className={inputClassName}
      />
      {localValue && (
        <button
          type="button"
          onClick={handleClear}
          aria-label="Clear search"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
};
