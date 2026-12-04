import React, { useEffect, useRef, useState } from 'react';
import { Calculator, Check, Copy, Delete, History, Maximize2, Minimize2, Move, X } from 'lucide-react';

interface FloatingCalculatorProps {
  onUseAmount?: (amount: string) => void;
}

export const FloatingCalculator: React.FC<FloatingCalculatorProps> = ({ onUseAmount }) => {
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [expression, setExpression] = useState('');
  const [display, setDisplay] = useState('0');
  const [history, setHistory] = useState<Array<{ expr: string; result: string }>>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < 768 : false));

  // Position remembered in current session (desktop)
  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== 'undefined' ? Math.max(16, window.innerWidth - 320) : 20,
    y: typeof window !== 'undefined' ? Math.max(80, window.innerHeight - 460) : 100,
  }));

  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      const dx = e.clientX - draggingRef.current.startX;
      const dy = e.clientY - draggingRef.current.startY;
      const maxX = Math.max(8, window.innerWidth - 280);
      const maxY = Math.max(8, window.innerHeight - 100);
      setPos({
        x: Math.min(maxX, Math.max(8, draggingRef.current.origX + dx)),
        y: Math.min(maxY, Math.max(8, draggingRef.current.origY + dy)),
      });
    };
    const handleUp = () => {
      draggingRef.current = null;
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, []);

  const safeEvaluate = (raw: string): string => {
    try {
      const cleaned = raw
        .replace(/×/g, '*')
        .replace(/÷/g, '/')
        .replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');
      if (!/^[0-9+\-*/().\s]+$/.test(cleaned)) return 'Error';
      const fn = new Function(`"use strict"; return (${cleaned});`);
      const val = fn();
      if (typeof val !== 'number' || !Number.isFinite(val)) return 'Error';
      return Number.isInteger(val) ? String(val) : String(Math.round(val * 10000) / 10000);
    } catch {
      return 'Error';
    }
  };

  const handleKey = (key: string) => {
    if (key === 'AC') {
      setExpression('');
      setDisplay('0');
      return;
    }
    if (key === 'DEL') {
      const next = expression.slice(0, -1);
      setExpression(next);
      setDisplay(next || '0');
      return;
    }
    if (key === '=') {
      if (!expression) return;
      const res = safeEvaluate(expression);
      setHistory((prev) => [{ expr: expression, result: res }, ...prev.slice(0, 14)]);
      setDisplay(res);
      setExpression(res === 'Error' ? '' : res);
      return;
    }
    const next = expression + key;
    setExpression(next);
    setDisplay(next);
  };

  const handleCopy = () => {
    const val = display === 'Error' ? '0' : display;
    navigator.clipboard?.writeText(val).catch(() => {});
    onUseAmount?.(val);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Open Calculator"
        aria-label="Open Calculator"
        className="no-print fixed bottom-[76px] right-3.5 lg:bottom-6 lg:right-6 z-30 flex items-center justify-center gap-2 w-12 h-12 sm:w-auto sm:h-auto sm:px-4 sm:py-3 rounded-2xl sm:rounded-full bg-[#0B1938] dark:bg-blue-600 text-white shadow-xl shadow-slate-900/20 hover:bg-blue-700 active:scale-95 transition-all cursor-pointer"
      >
        <Calculator className="w-5 h-5" />
        <span className="text-xs font-semibold hidden sm:inline whitespace-nowrap">Calculator</span>
      </button>
    );
  }

  const keypad = (
    <div className="p-3.5 sm:p-3 space-y-3 sm:space-y-2.5">
      {/* Display */}
      <div className="rounded-2xl sm:rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-right">
        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 min-h-[18px] truncate">
          {expression || '0'}
        </div>
        <div className="text-2xl sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
          {display}
        </div>
      </div>

      {/* Copy / Use Amount */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleCopy}
          className="flex-1 min-h-[42px] sm:min-h-0 flex items-center justify-center gap-1.5 rounded-xl sm:rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 py-2 sm:py-1.5 px-3 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/50 active:scale-[0.98] transition-all"
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          <span>{copied ? 'Copied & Ready' : 'Copy & Use Amount'}</span>
        </button>
      </div>

      {showHistory ? (
        <div className="max-h-56 overflow-y-auto space-y-1.5 border-t border-slate-200 dark:border-slate-800 pt-2">
          {history.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-6">No calculations yet.</p>
          ) : (
            history.map((h, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  setExpression(h.result);
                  setDisplay(h.result);
                  setShowHistory(false);
                }}
                className="w-full min-h-[42px] flex items-center justify-between text-xs px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 font-mono"
              >
                <span className="text-slate-500 truncate">{h.expr}</span>
                <span className="font-semibold text-slate-900 dark:text-white">= {h.result}</span>
              </button>
            ))
          )}
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-2 sm:gap-1.5">
          {['AC', 'DEL', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', '00', '='].map((k) => {
            const isOp = ['÷', '×', '-', '+', '='].includes(k);
            const isFn = ['AC', 'DEL', '%'].includes(k);
            return (
              <button
                key={k}
                type="button"
                onClick={() => handleKey(k)}
                className={`h-12 sm:h-10 rounded-xl sm:rounded-lg text-base sm:text-sm font-bold font-mono transition-transform active:scale-95 flex items-center justify-center ${
                  k === '='
                    ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-sm'
                    : isOp
                    ? 'bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 hover:bg-blue-100'
                    : isFn
                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-300'
                    : 'bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
              >
                {k === 'DEL' ? <Delete className="w-4 h-4" /> : k}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  // Mobile: Slide-up native bottom sheet
  if (isMobile) {
    return (
      <div
        className="no-print fixed inset-0 z-50 flex items-end bg-black/50 backdrop-blur-xs animate-fade-fast"
        onClick={() => setOpen(false)}
      >
        <div
          className="w-full rounded-t-3xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shadow-2xl pb-safe animate-sheet-up select-none"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="pt-2.5 pb-1">
            <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto" />
          </div>
          <div className="flex items-center justify-between px-4 py-1.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Calculator className="w-4 h-4 text-blue-600" />
              <span>Calculator</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                className={`p-2 rounded-xl text-xs font-semibold flex items-center gap-1 ${
                  showHistory ? 'bg-blue-50 dark:bg-blue-950 text-blue-600' : 'text-slate-500'
                }`}
              >
                <History className="w-4 h-4" />
                <span>History</span>
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
                aria-label="Close calculator"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          {keypad}
        </div>
      </div>
    );
  }

  // Desktop: Draggable floating calculator window
  const widthClass = maximized ? 'w-[340px]' : 'w-[288px]';

  return (
    <div
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      className={`no-print fixed z-50 ${widthClass} rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl select-none overflow-hidden`}
    >
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          draggingRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
        }}
        className="flex items-center justify-between px-3.5 py-2.5 bg-[#0B1938] text-white cursor-move touch-none"
      >
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Move className="w-3.5 h-3.5 text-slate-400" />
          <span>Calculator</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            title="Calculation History"
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
          >
            <History className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMinimized((m) => !m)}
            title={minimized ? 'Expand' : 'Minimize'}
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMaximized((m) => !m)}
            title="Toggle Size"
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            title="Close"
            className="p-1 rounded hover:bg-red-600 text-slate-300"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!minimized && keypad}
    </div>
  );
};
