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

  // Position remembered in current session
  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== 'undefined' ? Math.max(16, window.innerWidth - 320) : 20,
    y: typeof window !== 'undefined' ? Math.max(80, window.innerHeight - 460) : 100,
  }));

  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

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
        title="Open Movable Calculator"
        className="no-print fixed bottom-20 right-4 md:bottom-6 md:right-6 z-40 flex items-center gap-2 rounded-full bg-slate-900 dark:bg-blue-600 text-white px-4 py-3 shadow-lg hover:bg-blue-800 dark:hover:bg-blue-500 transition-transform active:scale-95 cursor-pointer"
      >
        <Calculator className="w-5 h-5" />
        <span className="text-xs font-semibold hidden sm:inline whitespace-nowrap">Calculator</span>
      </button>
    );
  }

  const widthClass = maximized ? 'w-[340px]' : 'w-[280px]';

  return (
    <div
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      className={`no-print fixed z-50 ${widthClass} rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl select-none overflow-hidden`}
    >
      {/* Draggable Header */}
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          draggingRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
        }}
        className="flex items-center justify-between px-3 py-2 bg-slate-900 text-white cursor-move touch-none"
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

      {!minimized && (
        <div className="p-3 space-y-2.5">
          {/* Display */}
          <div className="rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 text-right">
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 min-h-[16px] truncate">
              {expression || '0'}
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
              {display}
            </div>
          </div>

          {/* Copy / Use Amount */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 py-1.5 px-2 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied & Ready' : 'Copy Amount'}</span>
            </button>
          </div>

          {showHistory ? (
            <div className="max-h-52 overflow-y-auto space-y-1.5 border-t border-slate-200 dark:border-slate-800 pt-2">
              {history.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-4">No calculations yet.</p>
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
                    className="w-full flex items-center justify-between text-xs px-2 py-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 font-mono"
                  >
                    <span className="text-slate-500 truncate">{h.expr}</span>
                    <span className="font-semibold text-slate-900 dark:text-white">= {h.result}</span>
                  </button>
                ))
              )}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-1.5">
              {['AC', 'DEL', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', '00', '='].map((k) => {
                const isOp = ['÷', '×', '-', '+', '='].includes(k);
                const isFn = ['AC', 'DEL', '%'].includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => handleKey(k)}
                    className={`h-10 rounded-lg text-sm font-semibold font-mono transition-colors active:scale-95 flex items-center justify-center ${
                      k === '='
                        ? 'bg-blue-600 text-white hover:bg-blue-700'
                        : isOp
                        ? 'bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 hover:bg-blue-100'
                        : isFn
                        ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-300'
                        : 'bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {k === 'DEL' ? <Delete className="w-4 h-4" /> : k}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
