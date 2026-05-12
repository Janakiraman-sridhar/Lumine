import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';
import {
  type AuthState,
  getStoredAuth,
  signUp as authSignUp,
  signIn as authSignIn,
  ssoSignIn as authSsoSignIn,
  skipLogin as authSkipLogin,
  signOut as authSignOut,
  updateDisplayName as authUpdateDisplayName,
  updateAvatar as authUpdateAvatar,
  updateEmail as authUpdateEmail,
  updatePassword as authUpdatePassword,
} from '../stores/authStore';

interface AuthContextType extends AuthState {
  signUp: (email: string, password: string, displayName: string) => Promise<{ success: boolean; error?: string }>;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  ssoSignIn: (provider: 'google' | 'apple') => void;
  skipLogin: () => void;
  signOut: () => void;
  updateDisplayName: (name: string) => Promise<{ success: boolean; error?: string }>;
  updateAvatar: (avatar: string) => Promise<{ success: boolean }>;
  updateEmail: (email: string) => Promise<{ success: boolean; error?: string }>;
  updatePassword: (currentPassword: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(getStoredAuth);

  const signUp = useCallback(async (email: string, password: string, displayName: string) => {
    const result = await authSignUp(email, password, displayName);
    if (result.success && result.user) {
      setState({ user: result.user, isAuthenticated: true, isSkipped: false });
    }
    return { success: result.success, error: result.error };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await authSignIn(email, password);
    if (result.success && result.user) {
      setState({ user: result.user, isAuthenticated: true, isSkipped: false });
    }
    return { success: result.success, error: result.error };
  }, []);

  const ssoSignIn = useCallback((provider: 'google' | 'apple') => {
    const result = authSsoSignIn(provider);
    setState({ user: result.user, isAuthenticated: true, isSkipped: false });
  }, []);

  const skipLogin = useCallback(() => {
    const newState = authSkipLogin();
    setState(newState);
  }, []);

  const signOut = useCallback(() => {
    const newState = authSignOut();
    setState(newState);
  }, []);

  const updateDisplayName = useCallback(async (name: string) => {
    if (!state.user) return { success: false, error: 'Not logged in' };
    const result = await authUpdateDisplayName(state.user.id, name);
    if (result.success && result.user) {
      setState(prev => ({ ...prev, user: result.user! }));
    }
    return { success: result.success, error: result.error };
  }, [state.user]);

  const updateAvatar = useCallback(async (avatar: string) => {
    if (!state.user) return { success: false };
    const result = await authUpdateAvatar(state.user.id, avatar);
    if (result.success && result.user) {
      setState(prev => ({ ...prev, user: result.user! }));
    }
    return { success: result.success };
  }, [state.user]);

  const updateEmail = useCallback(async (email: string) => {
    if (!state.user) return { success: false, error: 'Not logged in' };
    const result = await authUpdateEmail(state.user.id, email);
    if (result.success && result.user) {
      setState(prev => ({ ...prev, user: result.user! }));
    }
    return { success: result.success, error: result.error };
  }, [state.user]);

  const updatePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    if (!state.user) return { success: false, error: 'Not logged in' };
    return authUpdatePassword(state.user.id, currentPassword, newPassword);
  }, [state.user]);

  return (
    <AuthContext.Provider value={{
      ...state,
      signUp, signIn, ssoSignIn, skipLogin, signOut,
      updateDisplayName, updateAvatar, updateEmail, updatePassword,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
