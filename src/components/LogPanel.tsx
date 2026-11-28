import React, {useEffect, useMemo, useRef, useState} from 'react';
import {LogEntry, LogLevel} from '../types/tunnel';
import {CheckIcon, CopyIcon, DownloadIcon, TrashIcon} from './Icons';

interface LogPanelProps {
  logs: LogEntry[];
  onClearLogs: () => void;
}

const LEVEL_COLORS: Record<LogLevel, string> = {
  INFO: 'text-[#66BB6A]',
  CORE: 'text-[#9BA3F8]',
  TLS: 'text-[#64B5F6]',
  LB: 'text-[#81C784]',
  DNS: 'text-[#FFB74D]',
  WARN: 'text-[#FFD54F]',
  ERR: 'text-[#EF5350]',
};

export const LogPanel: React.FC<LogPanelProps> = ({logs, onClearLogs}) => {
  const [filter, setFilter] = useState<'ALL' | LogLevel>('ALL');
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const filteredLogs = useMemo(() => {
    if (filter === 'ALL') return logs;
    return logs.filter((l) => l.level === filter);
  }, [logs, filter]);

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [filteredLogs, autoScroll]);

  const handleCopyLogs = async () => {
    const text = filteredLogs
      .map((l) => `[${l.timestamp}] [${l.level}] ${l.message}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Fallback ignored
    }
  };

  const handleDownloadLogs = () => {
    const text = filteredLogs
      .map((l) => `[${l.timestamp}] [${l.level}] ${l.message}`)
      .join('\n');
    const blob = new Blob([text], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vira-tunnel-pro-${Date.now()}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex h-full flex-col bg-[#121318]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#252630] bg-[#181920] px-4 py-2.5">
        <div className="flex items-center gap-1 overflow-x-auto">
          {(['ALL', 'CORE', 'LB', 'TLS', 'DNS', 'INFO', 'WARN'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setFilter(lvl)}
              className={`min-h-[32px] whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors ${
                filter === lvl
                  ? 'bg-[#313552] text-[#C5CAFF]'
                  : 'text-[#8E92A4] hover:bg-[#23242E] hover:text-[#E2E4EC]'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAutoScroll((v) => !v)}
            className={`min-h-[32px] whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors ${
              autoScroll
                ? 'border border-[#3E8E41]/60 bg-[#1C2E20] text-[#66BB6A]'
                : 'bg-[#23242E] text-[#8E92A4]'
            }`}
          >
            Auto-scroll
          </button>
          <button
            type="button"
            onClick={handleCopyLogs}
            title="Copy logs"
            className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-md bg-[#23242E] text-[#B8BCCB] transition-colors hover:bg-[#2E303D] hover:text-white"
          >
            {copied ? <CheckIcon size={15} className="text-[#66BB6A]" /> : <CopyIcon size={15} />}
          </button>
          <button
            type="button"
            onClick={handleDownloadLogs}
            title="Export log file"
            className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-md bg-[#23242E] text-[#B8BCCB] transition-colors hover:bg-[#2E303D] hover:text-white"
          >
            <DownloadIcon size={15} />
          </button>
          <button
            type="button"
            onClick={onClearLogs}
            title="Clear logs"
            className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-md bg-[#23242E] text-[#B8BCCB] transition-colors hover:bg-[#3A2225] hover:text-[#EF5350]"
          >
            <TrashIcon size={15} />
          </button>
        </div>
      </div>

      {/* Log Stream */}
      <div
        ref={scrollRef}
        className="font-mono-tabular flex-1 space-y-1.5 overflow-y-auto px-4 py-3 text-[12px] leading-relaxed"
      >
        {filteredLogs.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center text-center text-[#6D7182]">
            <p className="text-sm font-medium text-[#9CA0B0]">No log entries</p>
            <p className="mt-1 text-xs">Connect a tunnel or run Connection Check to record events.</p>
          </div>
        ) : (
          filteredLogs.map((entry) => (
            <div key={entry.id} className="flex items-start gap-2 break-words">
              <span className="shrink-0 text-[#666A7A]">[{entry.timestamp}]</span>
              <span className={`w-11 shrink-0 font-semibold ${LEVEL_COLORS[entry.level]}`}>
                {entry.level}
              </span>
              <span className="text-[#D4D7E2]">{entry.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
