import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { createTheme, CssBaseline, ThemeProvider } from '@mui/material';

export const HEADER_COLORS = [
  { id: 'oceanBlue', name: 'Ocean Blue', hex: '#1565c0' },
  { id: 'midnight', name: 'Midnight', hex: '#1e2a5a' },
  { id: 'forest', name: 'Forest', hex: '#1b7a3d' },
  { id: 'crimson', name: 'Crimson', hex: '#c62828' },
  { id: 'slate', name: 'Slate', hex: '#37474f' },
  { id: 'purple', name: 'Purple', hex: '#6a1b9a' },
  { id: 'teal', name: 'Teal', hex: '#00695c' },
  { id: 'amber', name: 'Amber', hex: '#e65100' },
  { id: 'indigo', name: 'Indigo', hex: '#3f51b5' },
  { id: 'violet', name: 'Violet', hex: '#6200ea' },
  { id: 'rose', name: 'Rose', hex: '#d81b60' },
  { id: 'emerald', name: 'Emerald', hex: '#00897b' },
  { id: 'sky', name: 'Sky', hex: '#0288d1' },
  { id: 'fuchsia', name: 'Fuchsia', hex: '#ab00c7' },
  { id: 'orange', name: 'Orange', hex: '#ef6c00' },
  { id: 'graphite', name: 'Graphite', hex: '#212121' },
] as const;

export type HeaderColorId = (typeof HEADER_COLORS)[number]['id'];
export type AppearanceMode = 'light' | 'dark';
export type AppearanceFontSize = 'small' | 'medium' | 'large';

export interface AppearanceSettingsState {
  mode: AppearanceMode;
  headerColor: HeaderColorId;
  fontSize: AppearanceFontSize;
  fixedHeader: boolean;
}

const STORAGE_KEY = 'vt_appearance_settings';

const DEFAULT_SETTINGS: AppearanceSettingsState = {
  mode: 'light',
  headerColor: 'oceanBlue',
  fontSize: 'medium',
  fixedHeader: true,
};

function isValidHeaderColor(value: unknown): value is HeaderColorId {
  return HEADER_COLORS.some((c) => c.id === value);
}

function loadInitialSettings(): AppearanceSettingsState {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppearanceSettingsState>;
    return {
      mode: parsed.mode === 'dark' ? 'dark' : 'light',
      headerColor: isValidHeaderColor(parsed.headerColor) ? parsed.headerColor : 'oceanBlue',
      fontSize:
        parsed.fontSize === 'small' || parsed.fontSize === 'large' ? parsed.fontSize : 'medium',
      fixedHeader: typeof parsed.fixedHeader === 'boolean' ? parsed.fixedHeader : true,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

interface AppearanceContextValue {
  settings: AppearanceSettingsState;
  activeColor: string;
  activeColorName: string;
  dialogOpen: boolean;
  setDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  toggleMode: () => void;
  setMode: (mode: AppearanceMode) => void;
  setHeaderColor: (colorId: HeaderColorId) => void;
  setFontSize: (fontSize: AppearanceFontSize) => void;
  toggleFixedHeader: () => void;
}

const AppearanceContext = createContext<AppearanceContextValue>({
  settings: DEFAULT_SETTINGS,
  activeColor: '#1565c0',
  activeColorName: 'Ocean Blue',
  dialogOpen: false,
  setDialogOpen: () => {},
  toggleMode: () => {},
  setMode: () => {},
  setHeaderColor: () => {},
  setFontSize: () => {},
  toggleFixedHeader: () => {},
});

export function AppearanceProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppearanceSettingsState>(loadInitialSettings);
  const [dialogOpen, setDialogOpen] = useState(false);

  const activePreset = useMemo(
    () => HEADER_COLORS.find((c) => c.id === settings.headerColor) ?? HEADER_COLORS[0],
    [settings.headerColor]
  );
  const activeColor = activePreset.hex;
  const activeColorName = activePreset.name;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota issues
    }
  }, [settings]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.mode);
    root.style.colorScheme = settings.mode;

    const rootFontPx =
      settings.fontSize === 'small' ? '14px' : settings.fontSize === 'large' ? '17.5px' : '16px';
    root.style.fontSize = rootFontPx;

    root.style.setProperty('--app-accent', activeColor);
    root.style.setProperty('--app-accent-soft', hexToRgba(activeColor, settings.mode === 'dark' ? 0.22 : 0.12));
    root.style.setProperty('--app-accent-border', hexToRgba(activeColor, settings.mode === 'dark' ? 0.45 : 0.32));
    root.style.setProperty('--app-accent-shadow', hexToRgba(activeColor, 0.28));
  }, [settings.mode, settings.fontSize, activeColor]);

  const toggleMode = useCallback(() => {
    setSettings((prev) => ({ ...prev, mode: prev.mode === 'light' ? 'dark' : 'light' }));
  }, []);

  const setMode = useCallback((mode: AppearanceMode) => {
    setSettings((prev) => ({ ...prev, mode }));
  }, []);

  const setHeaderColor = useCallback((headerColor: HeaderColorId) => {
    setSettings((prev) => ({ ...prev, headerColor }));
  }, []);

  const setFontSize = useCallback((fontSize: AppearanceFontSize) => {
    setSettings((prev) => ({ ...prev, fontSize }));
  }, []);

  const toggleFixedHeader = useCallback(() => {
    setSettings((prev) => ({ ...prev, fixedHeader: !prev.fixedHeader }));
  }, []);

  const muiFontSize = settings.fontSize === 'small' ? 12 : settings.fontSize === 'large' ? 16 : 14;

  const theme = useMemo(
    () =>
      createTheme({
        palette: {
          mode: settings.mode,
          primary: {
            main: activeColor,
          },
          background:
            settings.mode === 'light'
              ? {
                  default: '#EEF4FA',
                  paper: '#FFFFFF',
                }
              : {
                  default: '#0B1D33',
                  paper: '#122945',
                },
          text:
            settings.mode === 'light'
              ? {
                  primary: '#0F172A',
                  secondary: '#475569',
                }
              : {
                  primary: '#F1F5F9',
                  secondary: '#CBD5E1',
                },
        },
        typography: {
          fontSize: muiFontSize,
          fontFamily: '"DM Sans", "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
        },
        shape: {
          borderRadius: 10,
        },
      }),
    [settings.mode, activeColor, muiFontSize]
  );

  const value = useMemo(
    () => ({
      settings,
      activeColor,
      activeColorName,
      dialogOpen,
      setDialogOpen,
      toggleMode,
      setMode,
      setHeaderColor,
      setFontSize,
      toggleFixedHeader,
    }),
    [
      settings,
      activeColor,
      activeColorName,
      dialogOpen,
      toggleMode,
      setMode,
      setHeaderColor,
      setFontSize,
      toggleFixedHeader,
    ]
  );

  return (
    <AppearanceContext.Provider value={value}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </ThemeProvider>
    </AppearanceContext.Provider>
  );
}

export const useAppearance = () => useContext(AppearanceContext);
