import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search } from 'lucide-react';

export interface Command {
  id: string;
  label: string;
  hint?: string;
  icon?: React.ReactNode;
  run: () => void;
}

/** Ctrl/Cmd+K palette. Kept to a handful of commands so choosing stays instant. */
export const CommandMenu: React.FC<{ open: boolean; onClose: () => void; commands: Command[] }> = ({
  open,
  onClose,
  commands
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? commands.filter(c => c.label.toLowerCase().includes(needle)) : commands;
  }, [commands, query]);

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery('');
    setActiveIndex(0);
    inputRef.current?.focus();
    return () => {
      if (opener.current?.isConnected) opener.current.focus();
    };
  }, [open]);

  useEffect(() => setActiveIndex(0), [query]);

  if (!open) return null;

  const runCommand = (command: Command | undefined) => {
    if (!command) return;
    onClose();
    command.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(i => (results.length ? (i + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(i => (results.length ? (i - 1 + results.length) % results.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runCommand(results[activeIndex]);
    } else if (e.key === 'Tab') {
      e.preventDefault();
    }
  };

  return createPortal(
    <div className="modal-backdrop sm:items-start sm:pt-[14vh]" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command menu"
        data-testid="command-menu"
        className="modal sm:max-w-md overflow-hidden"
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-2 px-3.5 border-b border-line">
          <Search className="w-4 h-4 text-ink-3 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            role="combobox"
            aria-expanded="true"
            aria-controls="command-list"
            aria-activedescendant={results[activeIndex] ? `command-${results[activeIndex].id}` : undefined}
            aria-label="Search commands"
            placeholder="Type a command"
            className="flex-1 h-12 bg-transparent text-small text-ink placeholder:text-ink-4 focus:outline-none"
          />
          <kbd className="chip chip-neutral">Esc</kbd>
        </div>
        <ul id="command-list" role="listbox" aria-label="Commands" className="p-1.5 max-h-72 overflow-y-auto">
          {results.length === 0 && <li className="px-3 py-6 text-center text-caption text-ink-3">No matching command</li>}
          {results.map((command, index) => (
            <li
              key={command.id}
              id={`command-${command.id}`}
              role="option"
              aria-selected={index === activeIndex}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => runCommand(command)}
              className={`flex items-center gap-2.5 px-2.5 h-10 rounded-ctl text-small cursor-pointer ${
                index === activeIndex ? 'bg-cobalt-50 text-ink' : 'text-ink-2'
              }`}
            >
              <span className="w-4 h-4 text-ink-3 shrink-0 flex items-center justify-center" aria-hidden="true">
                {command.icon}
              </span>
              <span className="flex-1">{command.label}</span>
              {command.hint && <kbd className="chip chip-neutral">{command.hint}</kbd>}
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body
  );
};
