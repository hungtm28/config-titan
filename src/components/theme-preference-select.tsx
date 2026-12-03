'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useThemePreference, type ThemePreference } from '@/components/theme-provider';

const themeOptions: { value: ThemePreference; label: string }[] = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'System' },
];

export function ThemePreferenceSelect({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useThemePreference();

  return (
    <Select value={theme} onValueChange={(value) => {
      if (value === 'dark' || value === 'light' || value === 'system') {
        setTheme(value);
      }
    }}>
      <SelectTrigger
        aria-label="Color theme"
        className={compact ? 'h-9 w-[132px]' : 'h-10 w-full'}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {themeOptions.map((option) => {
          const Icon = option.value === 'dark'
            ? Moon
            : option.value === 'light'
              ? Sun
              : Monitor;
          return (
            <SelectItem key={option.value} value={option.value}>
              <span className="flex items-center gap-2">
                <Icon aria-hidden="true" className="size-4" />
                {option.label}
              </span>
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}
