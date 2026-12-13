import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api } from '../services/api';
import type { PlayerProfileDTO } from '../services/api';

interface AuthState {
  token: string | null;
  profile: PlayerProfileDTO | null;
  loading: boolean;
  error: string | null;

  register: (username: string, password: string, displayName?: string) => Promise<boolean>;
  registerWithEmail: (
    displayName: string,
    email: string,
    password: string,
    avatarColor?: string
  ) => Promise<boolean>;
  login: (identifier: string, password: string) => Promise<boolean>;
  continueAsGuest: (displayName?: string) => Promise<boolean>;
  setPlayerIdentity: (displayName: string, avatarColor?: string) => Promise<boolean>;
  updateAvatarColor: (avatarColor: string) => Promise<boolean>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  ensureSession: () => Promise<string | null>;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      profile: null,
      loading: false,
      error: null,

      register: async (username, password, displayName) => {
        set({ loading: true, error: null });
        try {
          const res = await api.register(username, password, displayName);
          set({ token: res.token, profile: res.profile, loading: false });
          return true;
        } catch (err) {
          set({
            loading: false,
            error: err instanceof Error ? err.message : 'Registration failed.',
          });
          return false;
        }
      },

      registerWithEmail: async (displayName, email, password, avatarColor) => {
        const cleanName = displayName.trim();
        const cleanEmail = email.trim().toLowerCase();
        if (cleanName.length < 2 || cleanName.length > 24) {
          set({ error: 'Display name must be between 2 and 24 characters.' });
          return false;
        }
        if (!cleanEmail || !cleanEmail.includes('@')) {
          set({ error: 'Please enter a valid email address.' });
          return false;
        }
        if (password.length < 8) {
          set({ error: 'Password must be at least 8 characters long.' });
          return false;
        }
        set({ loading: true, error: null });
        try {
          const existingToken = get().token;
          const isCurrentGuest = Boolean(existingToken && get().profile?.is_guest);
          const res = await api.registerWithEmail(
            {
              display_name: cleanName,
              email: cleanEmail,
              password,
              ...(avatarColor ? { avatar_color: avatarColor } : {}),
              upgrade_guest: isCurrentGuest,
            },
            isCurrentGuest ? existingToken : null
          );
          set({ token: res.token, profile: res.profile, loading: false });
          return true;
        } catch (err) {
          set({
            loading: false,
            error: err instanceof Error ? err.message : 'Could not create permanent account.',
          });
          return false;
        }
      },

      login: async (identifier, password) => {
        set({ loading: true, error: null });
        try {
          const res = await api.login(identifier.trim(), password);
          set({ token: res.token, profile: res.profile, loading: false });
          return true;
        } catch (err) {
          set({
            loading: false,
            error: err instanceof Error ? err.message : 'Login failed.',
          });
          return false;
        }
      },

      continueAsGuest: async (displayName) => {
        set({ loading: true, error: null });
        try {
          const res = await api.createGuest(displayName);
          set({ token: res.token, profile: res.profile, loading: false });
          return true;
        } catch (err) {
          set({
            loading: false,
            error: err instanceof Error ? err.message : 'Could not start session.',
          });
          return false;
        }
      },

      setPlayerIdentity: async (displayName, avatarColor) => {
        const clean = displayName.trim();
        if (clean.length < 2 || clean.length > 24) {
          set({ error: 'Name must be between 2 and 24 characters.' });
          return false;
        }
        set({ loading: true, error: null });
        try {
          const existingToken = get().token;
          if (existingToken) {
            const res = await api.updateMe(existingToken, {
              display_name: clean,
              ...(avatarColor ? { avatar_color: avatarColor } : {}),
            });
            set({ profile: res.profile, loading: false });
            return true;
          }
          const created = await api.createGuest(clean);
          if (avatarColor) {
            const updated = await api.updateMe(created.token, { avatar_color: avatarColor });
            set({ token: created.token, profile: updated.profile, loading: false });
          } else {
            set({ token: created.token, profile: created.profile, loading: false });
          }
          return true;
        } catch (err) {
          set({
            loading: false,
            error: err instanceof Error ? err.message : 'Could not update player name.',
          });
          return false;
        }
      },

      updateAvatarColor: async (avatarColor) => {
        const token = get().token;
        if (!token) return false;
        set({ loading: true, error: null });
        try {
          const res = await api.updateMe(token, { avatar_color: avatarColor });
          set({ profile: res.profile, loading: false });
          return true;
        } catch (err) {
          set({
            loading: false,
            error: err instanceof Error ? err.message : 'Could not update badge color.',
          });
          return false;
        }
      },

      changePassword: async (currentPassword, newPassword) => {
        const token = get().token;
        if (!token) return false;
        set({ loading: true, error: null });
        try {
          const res = await api.changePassword(token, currentPassword, newPassword);
          set({ token: res.token, loading: false });
          return true;
        } catch (err) {
          set({
            loading: false,
            error: err instanceof Error ? err.message : 'Password change failed.',
          });
          return false;
        }
      },

      ensureSession: async () => {
        const existing = get().token;
        if (existing) return existing;
        const ok = await get().continueAsGuest();
        return ok ? get().token : null;
      },

      refreshProfile: async () => {
        const token = get().token;
        if (!token) return;
        try {
          const res = await api.me(token);
          set({ profile: res.profile });
        } catch {
          // Token expired or invalid on server -> clear silently
          set({ token: null, profile: null });
        }
      },

      logout: async () => {
        const token = get().token;
        if (token) {
          await api.logout(token).catch(() => undefined);
        }
        set({ token: null, profile: null, error: null });
      },

      clearError: () => set({ error: null }),
    }),
    {
      name: 'pathclash-auth-v1',
      partialize: (s) => ({ token: s.token, profile: s.profile }),
    }
  )
);
