import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { SwapIcon } from './ui.js';
import { useTheme } from '../utils/theme.js';

export const ThemeToggle: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { theme, toggleTheme } = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      onClick={toggleTheme}
      data-testid="theme-toggle"
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className={`icon-btn hit-slop ${className}`}
    >
      <SwapIcon swapKey={theme}>{theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}</SwapIcon>
    </button>
  );
};
