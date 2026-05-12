import type { User } from '../types';
import { db, type StoredUser } from './db';

const AUTH_KEY = 'lumine_auth';
const USERS_KEY = 'lumine_users';

export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isSkipped: boolean;
}

export function getStoredAuth(): AuthState {
  try {
    const stored = localStorage.getItem(AUTH_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch {}
  return { user: null, isAuthenticated: false, isSkipped: false };
}

/** One-time migration: copy users from localStorage into IndexedDB when DB is empty. */
async function migrateUsersFromLocalStorage(): Promise<void> {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (!raw) return;
    const count = await db.users.count();
    if (count > 0) return; // already using DB
    const users: StoredUser[] = JSON.parse(raw);
    if (users.length > 0) {
      await db.users.bulkAdd(users);
    }
    localStorage.removeItem(USERS_KEY);
  } catch {}
}

/** Get all users from the app database (IndexedDB). Runs migration from localStorage on first use. */
export async function getStoredUsers(): Promise<StoredUser[]> {
  await migrateUsersFromLocalStorage();
  return db.users.toArray();
}

function saveAuth(state: AuthState) {
  localStorage.setItem(AUTH_KEY, JSON.stringify(state));
}

async function saveUsers(users: StoredUser[]) {
  await db.users.clear();
  if (users.length > 0) {
    await db.users.bulkAdd(users);
  }
}

export async function signUp(
  email: string,
  password: string,
  displayName: string
): Promise<{ success: boolean; error?: string; user?: User }> {
  const users = await getStoredUsers();
  const existing = users.find((u) => u.email === email);
  if (existing) {
    return { success: false, error: 'An account with this email already exists' };
  }

  const nameTaken = users.find((u) => u.displayName.toLowerCase() === displayName.toLowerCase());
  if (nameTaken) {
    return { success: false, error: 'This display name is already taken' };
  }

  const user: User = {
    id: crypto.randomUUID(),
    email,
    displayName,
    provider: 'email',
    createdAt: Date.now(),
  };

  const userWithPass: StoredUser = { ...user, passwordHash: btoa(password) };
  users.push(userWithPass);
  await saveUsers(users);

  const state: AuthState = { user, isAuthenticated: true, isSkipped: false };
  saveAuth(state);
  return { success: true, user };
}

export async function signIn(
  email: string,
  password: string
): Promise<{ success: boolean; error?: string; user?: User }> {
  const users = await getStoredUsers();
  const found = users.find((u) => u.email === email) as StoredUser | undefined;
  if (!found) {
    return { success: false, error: 'No account found with this email' };
  }
  if (found.passwordHash !== btoa(password)) {
    return { success: false, error: 'Incorrect password' };
  }

  const user: User = {
    id: found.id,
    email: found.email,
    displayName: found.displayName,
    avatar: found.avatar,
    provider: found.provider || 'email',
    createdAt: found.createdAt,
  };

  const state: AuthState = { user, isAuthenticated: true, isSkipped: false };
  saveAuth(state);
  return { success: true, user };
}

export function ssoSignIn(provider: 'google' | 'apple'): { success: boolean; user: User } {
  const user: User = {
    id: crypto.randomUUID(),
    email: `user@${provider}.com`,
    displayName: provider === 'google' ? 'Google User' : 'Apple User',
    provider,
    createdAt: Date.now(),
  };

  const state: AuthState = { user, isAuthenticated: true, isSkipped: false };
  saveAuth(state);
  return { success: true, user };
}

export function skipLogin(): AuthState {
  const state: AuthState = { user: null, isAuthenticated: false, isSkipped: true };
  saveAuth(state);
  return state;
}

export function signOut(): AuthState {
  const state: AuthState = { user: null, isAuthenticated: false, isSkipped: false };
  saveAuth(state);
  return state;
}

// --- Profile update functions ---

export async function updateDisplayName(
  userId: string,
  newName: string
): Promise<{ success: boolean; error?: string; user?: User }> {
  const users = await getStoredUsers();
  const nameTaken = users.find(
    (u) => u.displayName.toLowerCase() === newName.toLowerCase() && u.id !== userId
  );
  if (nameTaken) {
    return { success: false, error: 'This name is already taken by another user' };
  }

  const userIdx = users.findIndex((u) => u.id === userId);
  if (userIdx >= 0) {
    users[userIdx].displayName = newName;
    await saveUsers(users);
  }

  const auth = getStoredAuth();
  if (auth.user && auth.user.id === userId) {
    auth.user.displayName = newName;
    saveAuth(auth);
    return { success: true, user: auth.user };
  }
  return { success: true };
}

export async function updateAvatar(userId: string, avatar: string): Promise<{ success: boolean; user?: User }> {
  const users = await getStoredUsers();
  const userIdx = users.findIndex((u) => u.id === userId);
  if (userIdx >= 0) {
    users[userIdx].avatar = avatar;
    await saveUsers(users);
  }

  const auth = getStoredAuth();
  if (auth.user && auth.user.id === userId) {
    auth.user.avatar = avatar;
    saveAuth(auth);
    return { success: true, user: auth.user };
  }
  return { success: true };
}

export async function updateEmail(
  userId: string,
  newEmail: string
): Promise<{ success: boolean; error?: string; user?: User }> {
  const users = await getStoredUsers();
  const emailTaken = users.find((u) => u.email === newEmail && u.id !== userId);
  if (emailTaken) {
    return { success: false, error: 'This email is already in use' };
  }

  const userIdx = users.findIndex((u) => u.id === userId);
  if (userIdx >= 0) {
    users[userIdx].email = newEmail;
    await saveUsers(users);
  }

  const auth = getStoredAuth();
  if (auth.user && auth.user.id === userId) {
    auth.user.email = newEmail;
    saveAuth(auth);
    return { success: true, user: auth.user };
  }
  return { success: true };
}

export async function updatePassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  const users = await getStoredUsers();
  const found = users.find((u) => u.id === userId);
  if (!found) {
    return { success: false, error: 'User not found' };
  }
  if (found.passwordHash !== btoa(currentPassword)) {
    return { success: false, error: 'Current password is incorrect' };
  }
  found.passwordHash = btoa(newPassword);
  await saveUsers(users);
  return { success: true };
}
