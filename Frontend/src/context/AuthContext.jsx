import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import api, { checkSessionDedup } from '../services/api';
import {
  DEFAULT_TEAM_PERMISSIONS,
  FULL_ADMIN_PERMISSIONS,
  mergeTeamPermissions,
} from '../utils/teamPermissions';

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [authState, setAuthState] = useState({
    isAuthenticated: false,
    user: null,
    loading: true
  });

  const { isAuthenticated, user, loading } = authState;

  useEffect(() => {
    // Check both sessionStorage and localStorage for authentication on app load
    const sessionToken = sessionStorage.getItem('token');
    const localToken = localStorage.getItem('token');
    const token = sessionToken || localToken; // Prefer sessionStorage, fallback to localStorage

    const role = sessionStorage.getItem('role') || localStorage.getItem('role');
    const patientUser = sessionStorage.getItem('patientUser') || localStorage.getItem('patientUser');
    const userData = sessionStorage.getItem('userData') || localStorage.getItem('userData');

    let newAuthState = { isAuthenticated: false, user: null, loading: false };

    const safeParseJson = (raw, fallback = null) => {
      if (!raw) return fallback;
      try {
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    };

    if (token && role) {
      newAuthState.isAuthenticated = true;
      // For admins, restore full user data if available
      if (userData) {
        const parsedUser = safeParseJson(userData, null);
        if (parsedUser && typeof parsedUser === 'object') {
          newAuthState.user = parsedUser;

          // Ensure tenantSlug is synced on load if it exists in user data
          if (!localStorage.getItem('tenantSlug')) {
            const slug = parsedUser.organization?.slug || parsedUser.organizationId?.slug;
            if (slug) {
              localStorage.setItem('tenantSlug', slug);
            }
          }
        } else {
          newAuthState.user = { role, token };
        }
      } else {
        newAuthState.user = { role, token };
      }
    } else if (patientUser) {
      const userDataParsed = safeParseJson(patientUser, null);
      if (userDataParsed && typeof userDataParsed === 'object') {
        newAuthState.isAuthenticated = true;
        newAuthState.user = userDataParsed;
      }
    }

    setAuthState(newAuthState);

    // Listen for manual user data updates from background tasks
    const handleUserDataUpdated = (event) => {
      if (event.detail) {
        setAuthState(prev => ({
          ...prev,
          user: { ...prev.user, ...event.detail }
        }));
        const nextSessionData = safeParseJson(sessionStorage.getItem('userData'), {}) || {};
        sessionStorage.setItem('userData', JSON.stringify({ ...nextSessionData, ...event.detail }));
        if (localStorage.getItem('token')) {
          const currentData = safeParseJson(localStorage.getItem('userData'), {}) || {};
          localStorage.setItem('userData', JSON.stringify({ ...currentData, ...event.detail }));
        }
      }
    };

    window.addEventListener('user-data-updated', handleUserDataUpdated);
    return () => {
      window.removeEventListener('user-data-updated', handleUserDataUpdated);
    };
  }, []);

  const login = React.useCallback((userData, { rememberMe = true } = {}) => {
    setAuthState({
      isAuthenticated: true,
      user: userData,
      loading: false
    });
    
    // Always store session in sessionStorage; persist to localStorage only when Remember me is enabled
    if (userData.token) {
      sessionStorage.setItem('token', userData.token);
      const role = userData.role || 'patient';
      sessionStorage.setItem('role', role);
      sessionStorage.setItem('userData', JSON.stringify(userData));

      if (userData.name) {
        sessionStorage.setItem('userName', userData.name);
      }

      if (rememberMe) {
        localStorage.setItem('token', userData.token);
        localStorage.setItem('role', role);
        localStorage.setItem('userData', JSON.stringify(userData));
        localStorage.setItem('authRememberMe', 'true');
        if (userData.name) {
          localStorage.setItem('userName', userData.name);
        }
      } else {
        localStorage.removeItem('token');
        localStorage.removeItem('role');
        localStorage.removeItem('userData');
        localStorage.removeItem('userName');
        localStorage.removeItem('authRememberMe');
      }
      
      if (userData.organization?.slug) {
        localStorage.setItem('tenantSlug', userData.organization.slug);
      } else if (userData.organizationId?.slug) {
        localStorage.setItem('tenantSlug', userData.organizationId.slug);
      }
    } else {
      sessionStorage.setItem('patientUser', JSON.stringify(userData));
    }
    
    if (userData.token && sessionStorage.getItem('patientUser')) {
      sessionStorage.removeItem('patientUser');
    } else if (!userData.token && sessionStorage.getItem('token')) {
      sessionStorage.removeItem('token');
      sessionStorage.removeItem('role');
      sessionStorage.removeItem('userData');
      localStorage.removeItem('token');
      localStorage.removeItem('role');
      localStorage.removeItem('userData');
    }
  }, []);

  const logout = React.useCallback(() => {
    const activeToken = sessionStorage.getItem('token') || localStorage.getItem('token');
    if (activeToken && activeToken !== 'null' && activeToken !== 'undefined') {
      api.post('/auth/logout', {}, { headers: { Authorization: `Bearer ${activeToken}` } }).catch(() => {});
    }

    setAuthState({
      isAuthenticated: false,
      user: null,
      loading: false
    });
    
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('role');
    sessionStorage.removeItem('patientUser');
    sessionStorage.removeItem('userData');
    sessionStorage.removeItem('userName');
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    localStorage.removeItem('userData');
    localStorage.removeItem('patientUser');
    localStorage.removeItem('userName');
    localStorage.removeItem('tenantSlug');
    localStorage.removeItem('authRememberMe');
    try {
      Object.keys(sessionStorage).forEach((key) => {
        if (key.startsWith('gcal_popup_dismissed')) {
          sessionStorage.removeItem(key);
        }
      });
    } catch {
      // Ignore storage cleanup errors
    }
  }, []);

  const updateUser = React.useCallback((updatedUserData) => {
    setAuthState(prev => {
      const newUser = { ...prev.user, ...updatedUserData };
      
      sessionStorage.setItem('userData', JSON.stringify(newUser));
      if (localStorage.getItem('token')) {
        localStorage.setItem('userData', JSON.stringify(newUser));
      }
      
      if (newUser.organization?.slug) {
        localStorage.setItem('tenantSlug', newUser.organization.slug);
      } else if (newUser.organizationId?.slug) {
        localStorage.setItem('tenantSlug', newUser.organizationId.slug);
      }

      if (newUser.name) {
        sessionStorage.setItem('userName', newUser.name);
        if (localStorage.getItem('token')) {
          localStorage.setItem('userName', newUser.name);
        }
      }
      
      return { ...prev, user: newUser };
    });
  }, []);

  const isDentistClinic = useMemo(() => {
    const org = user?.organization || user?.organizationId;
    if (!org) return false;
    return (
      org.enabledModules?.dentist === true ||
      org.clinicType === "Dental" ||
      org.clinicType === "Dentist" ||
      org.specialist === "Dentist" ||
      org.specializations?.includes("Dentist")
    );
  }, [user]);

  const refreshSession = useCallback(async () => {
    const token = sessionStorage.getItem('token') || localStorage.getItem('token');
    const role = (sessionStorage.getItem('role') || localStorage.getItem('role') || '').toLowerCase();
    if (!token || role === 'patient') return;
    try {
      const res = await checkSessionDedup();
      const serverUser = res?.data?.user;
      if (serverUser) {
        setAuthState((prev) => {
          if (!prev.isAuthenticated) return prev;
          const mergedUser = { ...prev.user, ...serverUser };
          sessionStorage.setItem('userData', JSON.stringify(mergedUser));
          if (localStorage.getItem('token')) {
            localStorage.setItem('userData', JSON.stringify(mergedUser));
          }
          return { ...prev, user: mergedUser };
        });
      }
    } catch {
      // Ignore silent refresh failures
    }
  }, []);

  useEffect(() => {
    const token = sessionStorage.getItem('token') || localStorage.getItem('token');
    if (token) {
      refreshSession();
    }
    const onFocus = () => refreshSession();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshSession]);

  const permissions = useMemo(() => {
    const role = String(user?.role || '').toLowerCase().trim();
    if (['superadmin', 'orgadmin', 'admin'].includes(role)) {
      return mergeTeamPermissions(FULL_ADMIN_PERMISSIONS);
    }
    return mergeTeamPermissions(DEFAULT_TEAM_PERMISSIONS, user?.permissions);
  }, [user]);

  const hasPermission = useCallback(
    (moduleKey, action = 'view') => {
      const role = String(user?.role || '').toLowerCase().trim();
      if (['superadmin', 'orgadmin', 'admin'].includes(role)) return true;
      return Boolean(permissions?.[moduleKey]?.[action]);
    },
    [user?.role, permissions]
  );

  const value = useMemo(() => ({
    isAuthenticated,
    user,
    login,
    logout,
    updateUser,
    refreshSession,
    permissions,
    hasPermission,
    loading,
    isDentistClinic,
  }), [isAuthenticated, user, login, logout, updateUser, refreshSession, permissions, hasPermission, loading, isDentistClinic]);


  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
