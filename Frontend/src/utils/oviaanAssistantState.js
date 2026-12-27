const STORAGE_PREFIX = 'oviaan_ai_activated';
export const OVIAAN_ACTIVATION_EVENT = 'oviaan:activation-changed';

export const getOviaanActivationStorageKey = (user) => {
  const uid = user?._id || user?.id || user?.userId;
  return uid ? `${STORAGE_PREFIX}_${uid}` : STORAGE_PREFIX;
};

export const isOviaanAiActivated = (user) => {
  try {
    const key = getOviaanActivationStorageKey(user);
    return localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
};

export const setOviaanAiActivated = (user, enabled) => {
  const next = Boolean(enabled);
  try {
    const key = getOviaanActivationStorageKey(user);
    localStorage.setItem(key, next ? 'true' : 'false');
  } catch {
    // Ignore storage quota / private mode errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(OVIAAN_ACTIVATION_EVENT, {
        detail: {
          enabled: next,
          userId: user?._id || user?.id || user?.userId || null,
        },
      })
    );
  }
  return next;
};
