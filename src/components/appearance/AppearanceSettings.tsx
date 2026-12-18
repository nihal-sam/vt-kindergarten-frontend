import React, { useState } from 'react';
import {
  Box,
  Dialog,
  Divider,
  Fab,
  IconButton,
  Popover,
  Switch,
  Tooltip,
  Typography,
} from '@mui/material';
import SettingsIcon from '@mui/icons-material/Settings';
import LightModeIcon from '@mui/icons-material/LightMode';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import CloseIcon from '@mui/icons-material/Close';
import {
  HEADER_COLORS,
  useAppearance,
  type AppearanceFontSize,
} from '../../context/AppearanceContext';

const FONT_SIZES: AppearanceFontSize[] = ['small', 'medium', 'large'];

function AppearancePanelContent() {
  const {
    settings,
    activeColor,
    toggleMode,
    setHeaderColor,
    setFontSize,
    toggleFixedHeader,
  } = useAppearance();

  return (
    <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
      {/* 1. Light / Dark Mode */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {settings.mode === 'light' ? (
            <LightModeIcon fontSize="small" color="action" />
          ) : (
            <DarkModeIcon fontSize="small" color="action" />
          )}
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
            {settings.mode === 'light' ? 'LIGHT MODE' : 'DARK MODE'}
          </Typography>
        </Box>
        <Switch
          size="small"
          checked={settings.mode === 'dark'}
          onChange={toggleMode}
          slotProps={{ input: { 'aria-label': 'Toggle dark mode' } }}
        />
      </Box>

      <Divider />

      {/* 2. Header Color (16 swatches in 6-column grid) */}
      <Box>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ fontWeight: 700, mb: 1, display: 'block' }}
        >
          HEADER COLOR
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 1 }}>
          {HEADER_COLORS.map((color) => {
            const isSelected = settings.headerColor === color.id;
            return (
              <Tooltip key={color.id} title={color.name} arrow>
                <Box
                  role="button"
                  tabIndex={0}
                  aria-label={color.name}
                  aria-pressed={isSelected}
                  onClick={() => setHeaderColor(color.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setHeaderColor(color.id);
                    }
                  }}
                  sx={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    bgcolor: color.hex,
                    cursor: 'pointer',
                    border: isSelected ? '2.5px solid #0f172a' : '2px solid transparent',
                    boxShadow: isSelected ? '0 0 0 2px #fff inset' : 'none',
                    transition: 'transform 0.15s',
                    '&:hover': { transform: 'scale(1.1)' },
                  }}
                />
              </Tooltip>
            );
          })}
        </Box>
      </Box>

      <Divider />

      {/* 3. Font Size (Small / Medium / Large) */}
      <Box>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ fontWeight: 700, mb: 1, display: 'block' }}
        >
          FONT SIZE
        </Typography>
        <Box sx={{ display: 'flex', gap: 1 }}>
          {FONT_SIZES.map((size) => {
            const isSelected = settings.fontSize === size;
            return (
              <Box
                key={size}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                onClick={() => setFontSize(size)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setFontSize(size);
                  }
                }}
                sx={{
                  flex: 1,
                  textAlign: 'center',
                  py: 0.75,
                  borderRadius: 2,
                  cursor: 'pointer',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  textTransform: 'capitalize',
                  bgcolor: isSelected ? activeColor : 'action.hover',
                  color: isSelected ? '#fff' : 'text.primary',
                  border: '1px solid',
                  borderColor: isSelected ? activeColor : 'divider',
                  transition: 'all 0.15s',
                }}
              >
                {size}
              </Box>
            );
          })}
        </Box>
      </Box>

      <Divider />

      {/* 4. Fixed Header */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
          FIXED HEADER
        </Typography>
        <Switch
          size="small"
          checked={settings.fixedHeader}
          onChange={toggleFixedHeader}
          slotProps={{ input: { 'aria-label': 'Toggle fixed header' } }}
        />
      </Box>
    </Box>
  );
}

export function AppearanceSettings() {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const { activeColor, dialogOpen, setDialogOpen } = useAppearance();

  const open = Boolean(anchorEl);

  return (
    <>
      {/* Floating Gear Button (bottom-right) */}
      <Fab
        className="no-print"
        size="small"
        color="primary"
        aria-label="Appearance settings"
        onClick={(e) => setAnchorEl(e.currentTarget)}
        sx={{
          position: 'fixed',
          bottom: 14,
          right: 14,
          zIndex: 1300,
          display: { xs: 'none', md: 'inline-flex' },
          bgcolor: activeColor,
          color: '#fff',
          opacity: 0.6,
          boxShadow: 4,
          transition: 'opacity 0.2s ease',
          '&:hover': { bgcolor: activeColor, filter: 'brightness(0.92)', opacity: 1 },
        }}
      >
        <SettingsIcon />
      </Fab>

      {/* Appearance Popover Card */}
      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        slotProps={{
          paper: {
            sx: {
              width: 280,
              borderRadius: 3,
              overflow: 'hidden',
              boxShadow: 6,
            },
          },
        }}
      >
        <Box
          sx={{
            bgcolor: activeColor,
            color: '#fff',
            px: 2,
            py: 1.5,
            display: 'flex',
            alignItems: 'center',
            gap: 1,
          }}
        >
          <SettingsIcon fontSize="small" />
          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
            Appearance
          </Typography>
        </Box>
        <AppearancePanelContent />
      </Popover>

      {/* Centered Dialog Modal (opened from top-right user menu) */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        slotProps={{
          paper: {
            sx: {
              width: 320,
              maxWidth: '92vw',
              borderRadius: 3,
              overflow: 'hidden',
              boxShadow: 10,
            },
          },
        }}
      >
        <Box
          sx={{
            bgcolor: activeColor,
            color: '#fff',
            px: 2,
            py: 1.5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <SettingsIcon fontSize="small" />
            <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
              Appearance Settings
            </Typography>
          </Box>
          <IconButton
            size="small"
            aria-label="Close appearance settings"
            onClick={() => setDialogOpen(false)}
            sx={{ color: '#fff' }}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </Box>
        <AppearancePanelContent />
      </Dialog>
    </>
  );
}
