import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { stopTricycleBackgroundGps } from '../services/tricycleBackgroundGps';
import { revokePushDeviceOnLogout } from '../services/pushDeviceApi';

// Conserve les rôles historiques pour ne pas casser les dashboards / écrans conducteurs.
export type UserRole = 'USER' | 'CLIENT' | 'CONDUCTEUR' | 'CHAUFFEUR' | 'ADMIN';

export interface AuthUser {
  id: string;
  nom: string;
  prenom?: string | null;
  email?: string | null;
  telephone: string;
  role: UserRole;
  photo?: string | null;
  isVerified: boolean;
  isBlocked?: boolean;
  moyenPaiement?: unknown;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthSession {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

interface AuthState {
  sessionEpoch: number;
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  initialScreen: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setSession: (session: AuthSession) => Promise<void>;
  setUser: (user: AuthUser) => Promise<void>;
  updateUser: (data: Partial<AuthUser>) => Promise<void>;
  setTokens: (accessToken: string, refreshToken: string) => Promise<void>;
  logout: () => Promise<void>;
  loadAuthData: () => Promise<void>;
  clearInitialScreen: () => void;
}

const KEYS = ['accessToken', 'refreshToken', 'user'] as const;

const getInitialScreen = (role: UserRole): string => {
  if (role === 'CONDUCTEUR') return 'screens/ConducteurCoursesScreen';
  if (role === 'CHAUFFEUR') return 'screens/ChauffeurLivraisonsScreen';
  return '(tabs)';
};

function isAuthUser(value: unknown): value is AuthUser {
  if (!value || typeof value !== 'object') return false;
  const user = value as Partial<AuthUser>;
  return (
    typeof user.id === 'string' && user.id.length > 0 &&
    typeof user.nom === 'string' && user.nom.length > 0 &&
    typeof user.telephone === 'string' && user.telephone.length > 0 &&
    ['USER', 'CLIENT', 'CONDUCTEUR', 'CHAUFFEUR', 'ADMIN'].includes(String(user.role)) &&
    typeof user.isVerified === 'boolean'
  );
}

const EMPTY_AUTH = {
  user: null,
  accessToken: null,
  refreshToken: null,
  initialScreen: null,
  isAuthenticated: false,
  isLoading: false,
} as const;

let logoutGeneration = 0;
let authQueue: Promise<unknown> = Promise.resolve();
function serial<T>(operation: () => Promise<T>): Promise<T> {
  const result = authQueue.then(operation);
  authQueue = result.catch(() => undefined);
  return result;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  ...EMPTY_AUTH,
  isLoading: true,
  sessionEpoch: 0,

  setSession: ({ user, accessToken, refreshToken }) => {
    const generation = logoutGeneration;
    return serial(async () => {
    if (generation !== logoutGeneration) return;
    if (!isAuthUser(user) || !accessToken?.trim() || !refreshToken?.trim()) {
      throw new Error('Session MESSAY incomplète ou invalide.');
    }
    await AsyncStorage.multiSet([
      ['accessToken', accessToken],
      ['refreshToken', refreshToken],
      ['user', JSON.stringify(user)],
    ]);
    if (generation !== logoutGeneration) return;
    set({
      sessionEpoch: get().sessionEpoch + 1,
      user,
      accessToken,
      refreshToken,
      initialScreen: getInitialScreen(user.role),
      isAuthenticated: true,
      isLoading: false,
    });
    });
  },

  setUser: (user) => {
    const generation = logoutGeneration;
    return serial(async () => {
    if (generation !== logoutGeneration) return;
    if (!isAuthUser(user)) throw new Error('Profil utilisateur invalide.');
    await AsyncStorage.setItem('user', JSON.stringify(user));
    if (generation !== logoutGeneration) return;
    set({
      sessionEpoch: get().sessionEpoch + (get().user?.id === user.id ? 0 : 1),
      user,
      initialScreen: getInitialScreen(user.role),
      isAuthenticated: Boolean(get().accessToken),
      isLoading: false,
    });
    });
  },

  updateUser: (data) => {
    const epoch = get().sessionEpoch;
    return serial(async () => {
    if (get().sessionEpoch !== epoch) throw new Error('Session modifiée.');
    const currentUser = get().user;
    if (!currentUser) return;
    const updatedUser = { ...currentUser, ...data };
    if (!isAuthUser(updatedUser)) throw new Error('Mise à jour du profil invalide.');
    await AsyncStorage.setItem('user', JSON.stringify(updatedUser));
    if (get().sessionEpoch !== epoch) return;
    set({ user: updatedUser, initialScreen: getInitialScreen(updatedUser.role) });
    });
  },

  setTokens: (accessToken, refreshToken) => {
    const epoch = get().sessionEpoch;
    return serial(async () => {
    if (get().sessionEpoch !== epoch) throw new Error('Session modifiée.');
    if (!accessToken?.trim() || !refreshToken?.trim()) {
      throw new Error('Tokens MESSAY manquants.');
    }
    await AsyncStorage.multiSet([
      ['accessToken', accessToken],
      ['refreshToken', refreshToken],
    ]);
    if (get().sessionEpoch !== epoch) return;
    set({
      accessToken,
      refreshToken,
      isAuthenticated: Boolean(get().user),
      isLoading: false,
    });
    });
  },

  logout: () => {
    const token = get().accessToken;
    logoutGeneration += 1;
    const cleanup = serial(async () => {
    try {
      await stopTricycleBackgroundGps();
    } catch (error) {
      console.warn('[MESSAY/GPS] Arrêt natif échoué', error);
    }
    if (token) {
      try {
        await revokePushDeviceOnLogout(token);
      } catch (error) {
        // Une connexion indisponible ne doit pas empêcher la déconnexion.
        console.warn('[MESSAY/PUSH] Révocation différée nécessaire :',
          error instanceof Error ? error.message : 'Erreur réseau');
      }
    }
    await AsyncStorage.multiRemove([...KEYS]);
    });
    set({ ...EMPTY_AUTH, sessionEpoch: get().sessionEpoch + 1 });
    return cleanup;
  },

  loadAuthData: () => {
    const generation = logoutGeneration;
    return serial(async () => {
    if (generation !== logoutGeneration) return;
    try {
      const results = await AsyncStorage.multiGet([...KEYS]);
      if (generation !== logoutGeneration) return;
      const values = Object.fromEntries(results) as Record<string, string | null>;
      const { accessToken, refreshToken, user: userJson } = values;
      if (!accessToken || !userJson) {
        set(EMPTY_AUTH);
        return;
      }
      const user: unknown = JSON.parse(userJson);
      if (!isAuthUser(user)) {
        await AsyncStorage.multiRemove([...KEYS]);
        if (generation !== logoutGeneration) return;
        set(EMPTY_AUTH);
        return;
      }
      set({
        sessionEpoch: get().sessionEpoch + 1,
        user,
        accessToken,
        refreshToken: refreshToken ?? null,
        initialScreen: getInitialScreen(user.role),
        isAuthenticated: true,
        isLoading: false,
      });
    } catch (error) {
      if (generation !== logoutGeneration) return;
      console.error('[MESSAY AUTH] Restauration impossible', error);
      set(EMPTY_AUTH);
    }
    });
  },

  clearInitialScreen: () => set({ initialScreen: null }),
}));
