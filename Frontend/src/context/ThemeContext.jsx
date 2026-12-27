import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { updateUser as updateUserData } from '../api/userApi';
import {
  DEFAULT_THEME_PREFERENCE,
  resolveThemeTokens,
  normalizeHex,
} from '../utils/themePresets';

const ThemeContext = createContext(null);

export const useAppTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useAppTheme must be used within a ThemeProvider');
  }
  return ctx;
};

const getThemeStorageKey = (orgId, userId) => {
  if (orgId) return `oviaan_theme_org_${orgId}`;
  if (userId) return `oviaan_theme_pref_${userId}`;
  return 'oviaan_theme_pref';
};

const readStoredTheme = (orgId, userId) => {
  try {
    const key = getThemeStorageKey(orgId, userId);
    const raw =
      localStorage.getItem(key) ||
      (!orgId && !userId ? localStorage.getItem('oviaan_theme_pref') : null);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_THEME_PREFERENCE, ...parsed };
    }
  } catch (_) {}
  return { ...DEFAULT_THEME_PREFERENCE };
};

const writeStoredTheme = (orgId, userId, pref) => {
  try {
    const json = JSON.stringify(pref);
    const key = getThemeStorageKey(orgId, userId);
    localStorage.setItem(key, json);
    if (!orgId && !userId) {
      localStorage.setItem('oviaan_theme_pref', json);
    }
  } catch (_) {}
};

const PALETTE_FAMILIES = ['indigo', 'blue', 'purple', 'violet'];
const PALETTE_SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

const clearThemeVariables = (root) => {
  const vars = [
    '--theme-accent',
    '--theme-accent-rgb',
    '--theme-accent-hover',
    '--theme-accent-tint',
    '--theme-accent-soft',
    '--theme-on-accent',
    '--theme-sidebar-top',
    '--theme-sidebar-mid',
    '--theme-sidebar-bottom',
    '--theme-sidebar-gradient',
    '--theme-page-bg',
    '--theme-surface',
    '--theme-surface-muted',
    '--theme-border',
    '--theme-text',
    '--theme-text-muted',
    '--theme-dir-primary',
    '--theme-dir-border',
    '--theme-dir-tint',
    '--theme-dir-soft',
    '--oviaan-primary',
    '--oviaan-primary-dark',
    '--oviaan-secondary',
    '--oviaan-bg',
  ];
  vars.forEach((v) => root.style.removeProperty(v));
  PALETTE_FAMILIES.forEach((family) => {
    PALETTE_SHADES.forEach((shade) => {
      root.style.removeProperty(`--color-${family}-${shade}`);
    });
  });
};

export const ThemeProvider = ({ children }) => {
  const { user, isAuthenticated, updateUser } = useAuth();
  const userId = user?.id || user?._id || null;
  const orgId =
    user?.organization?.id ||
    user?.organization?._id ||
    user?.organizationId?._id ||
    (typeof user?.organizationId === 'string' ? user.organizationId : null) ||
    null;
  const role = String(user?.role || '').toLowerCase();
  const isAdminScoped =
    Boolean(isAuthenticated) &&
    ['admin', 'orgadmin', 'superadmin', 'receptionist', 'doctor'].includes(role);

  // Strictly isolate clinic themes per Organization: if an organization exists on the session,
  // read only that organization's themePreference (defaulting to Oviaan) and never bleed user.themePreference across clinics.
  const orgThemePref =
    user?.organization?.themePreference ||
    (typeof user?.organizationId === 'object' ? user.organizationId?.themePreference : null) ||
    null;
  const serverThemePreference = orgId
    ? orgThemePref || DEFAULT_THEME_PREFERENCE
    : user?.themePreference || null;

  const [savedTheme, setSavedTheme] = useState(() => readStoredTheme(orgId, userId));
  const [draftTheme, setDraftTheme] = useState(null);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  // Sync saved theme whenever user/organization session loads / switches clinic / logs in
  useEffect(() => {
    if (!isAdminScoped) {
      setDraftTheme(null);
      return;
    }
    if (serverThemePreference && (serverThemePreference.accentColor || serverThemePreference.colorMode || serverThemePreference.presetId)) {
      const synced = {
        ...DEFAULT_THEME_PREFERENCE,
        ...serverThemePreference,
        accentColor: normalizeHex(serverThemePreference.accentColor || DEFAULT_THEME_PREFERENCE.accentColor),
      };
      setSavedTheme(synced);
      writeStoredTheme(orgId, userId, synced);
    } else {
      setSavedTheme(readStoredTheme(orgId, userId));
    }
  }, [isAdminScoped, orgId, userId, serverThemePreference]);

  // Watch OS color scheme for "system" colorMode
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e) => setSystemDark(Boolean(e.matches));
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const activeTheme = draftTheme || savedTheme;
  const tokens = useMemo(
    () => resolveThemeTokens(activeTheme, systemDark),
    [activeTheme, systemDark]
  );

  // Apply CSS variables + dark class on <html>
  useEffect(() => {
    const root = window.document.documentElement;

    if (!isAdminScoped) {
      root.removeAttribute('data-oviaan-themed');
      root.removeAttribute('data-oviaan-theme');
      clearThemeVariables(root);
      const fallbackTheme = localStorage.getItem('theme') || 'light';
      root.classList.toggle('dark', fallbackTheme === 'dark');
      return;
    }

    const themeAttr = tokens.isDefaultOviaan
      ? 'oviaan'
      : tokens.isCustom
      ? 'custom'
      : tokens.presetId || 'custom';

    root.setAttribute('data-oviaan-themed', 'true');
    root.setAttribute('data-oviaan-theme', themeAttr);
    root.classList.toggle('dark', tokens.isDark);

    root.style.setProperty('--theme-accent', tokens.accent);
    root.style.setProperty('--theme-accent-rgb', tokens.accentRgb);
    root.style.setProperty('--theme-accent-hover', tokens.accentHover);
    root.style.setProperty('--theme-accent-tint', tokens.accentTint);
    root.style.setProperty('--theme-accent-soft', tokens.accentSoft);
    root.style.setProperty('--theme-on-accent', tokens.onAccentText);
    root.style.setProperty('--theme-sidebar-top', tokens.sidebarTop);
    root.style.setProperty('--theme-sidebar-mid', tokens.sidebarMid);
    root.style.setProperty('--theme-sidebar-bottom', tokens.sidebarBottom);
    root.style.setProperty('--theme-sidebar-gradient', tokens.sidebarGradient);
    root.style.setProperty('--theme-page-bg', tokens.pageBg);
    root.style.setProperty('--theme-surface', tokens.isDark ? '#111827' : '#FFFFFF');
    root.style.setProperty('--theme-surface-muted', tokens.isDark ? '#1E293B' : '#F8FAFC');
    root.style.setProperty('--theme-border', tokens.isDark ? '#334155' : '#E2E8F0');
    root.style.setProperty('--theme-text', tokens.isDark ? '#F8FAFC' : '#0F172A');
    root.style.setProperty('--theme-text-muted', tokens.isDark ? '#94A3B8' : '#64748B');

    // Directory filter/column controls: blue matching sidebar (#110A3B) on default Oviaan theme,
    // and dynamically tracks the admin's selected accent & sidebar colors on any custom/preset theme.
    const dirPrimary = tokens.isDefaultOviaan ? '#110A3B' : tokens.accent;
    const dirBorder = tokens.isDefaultOviaan ? '#110A3B' : tokens.sidebarTop;
    const dirTint = tokens.isDefaultOviaan ? '#EEF2FF' : tokens.accentTint;
    const dirSoft = tokens.isDefaultOviaan ? 'rgba(17, 10, 59, 0.10)' : tokens.accentSoft;
    root.style.setProperty('--theme-dir-primary', dirPrimary);
    root.style.setProperty('--theme-dir-border', dirBorder);
    root.style.setProperty('--theme-dir-tint', dirTint);
    root.style.setProperty('--theme-dir-soft', dirSoft);

    // Dynamically remap Tailwind v4 accent palettes (indigo, blue, purple, violet) across EVERY page
    // whenever an organization customizes its theme beyond the untouched Oviaan default.
    if (!tokens.isDefaultOviaan && tokens.palette) {
      PALETTE_FAMILIES.forEach((family) => {
        PALETTE_SHADES.forEach((shade) => {
          root.style.setProperty(`--color-${family}-${shade}`, tokens.palette[shade]);
        });
      });
    } else {
      PALETTE_FAMILIES.forEach((family) => {
        PALETTE_SHADES.forEach((shade) => {
          root.style.removeProperty(`--color-${family}-${shade}`);
        });
      });
    }

    // Sync compatibility tokens
    root.style.setProperty('--oviaan-primary', tokens.accent);
    root.style.setProperty('--oviaan-primary-dark', tokens.accentHover);
    root.style.setProperty('--oviaan-secondary', tokens.accentTint);
    root.style.setProperty('--oviaan-bg', tokens.pageBg);
  }, [isAdminScoped, tokens]);

  const previewTheme = useCallback((partialOrFull) => {
    setDraftTheme((prev) => ({
      ...(prev || savedTheme),
      ...partialOrFull,
    }));
  }, [savedTheme]);

  const revertPreview = useCallback(() => {
    setDraftTheme(null);
  }, []);

  const saveTheme = useCallback(
    async (explicitTheme) => {
      const nextTheme = {
        ...DEFAULT_THEME_PREFERENCE,
        ...(explicitTheme || draftTheme || savedTheme),
      };
      nextTheme.accentColor = normalizeHex(nextTheme.accentColor);

      setSavedTheme(nextTheme);
      setDraftTheme(null);
      writeStoredTheme(orgId, userId, nextTheme);
      if (!orgId) {
        localStorage.setItem(
          'theme',
          resolveThemeTokens(nextTheme, systemDark).isDark ? 'dark' : 'light'
        );
      }

      if (userId) {
        try {
          await updateUserData(userId, { themePreference: nextTheme });
          if (typeof updateUser === 'function') {
            updateUser({
              themePreference: nextTheme,
              ...(user?.organization
                ? { organization: { ...user.organization, themePreference: nextTheme } }
                : {}),
            });
          }
        } catch (err) {
          console.error('[ThemeContext] Failed to persist themePreference to server:', err);
          throw err;
        }
      }
      return nextTheme;
    },
    [draftTheme, savedTheme, orgId, userId, systemDark, updateUser, user?.organization]
  );

  const value = useMemo(
    () => ({
      savedTheme,
      activeTheme,
      tokens,
      isPreviewing: Boolean(draftTheme),
      previewTheme,
      revertPreview,
      saveTheme,
    }),
    [savedTheme, activeTheme, tokens, draftTheme, previewTheme, revertPreview, saveTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};
