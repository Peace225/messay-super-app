import '../src/services/tricycleBackgroundGps';
import { useEffect } from 'react';
import { Stack, useRouter, useSegments, useRootNavigationState } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '../src/store/authStore';

const queryClient = new QueryClient();

export default function RootLayout() {
  const { loadAuthData, isLoading, isAuthenticated, user } = useAuthStore();
  const segments = useSegments();
  const router = useRouter();
  const navigationState = useRootNavigationState();

  useEffect(() => {
    loadAuthData();
  }, []);

  useEffect(() => {
    const isNavReady = navigationState?.key;
    if (isLoading ||!isNavReady) return;

    const rootSegment = segments[0];
    const inAuthGroup = rootSegment === '(auth)';
    const inTabsGroup = rootSegment === '(tabs)';
    const inDashboard = rootSegment === 'conducteur-dashboard' ||
                       rootSegment === 'chauffeur-dashboard';

    // CAS 1 : protection de toutes les routes privées.
    if (!isAuthenticated || !user) {
      const isEntry = !rootSegment || rootSegment === 'index';

      // L'inscription, la connexion et la route initiale
      // restent accessibles sans session.
      if (!inAuthGroup && !isEntry) {
        router.replace('/(auth)/login');
      }
      return;
    }

    // 🛡 CAS 2 : UTILISATEUR CONNECTÉ
    if (isAuthenticated && user) {
      const role = user.role;

      // Si connecté et sur login/register → redirige vers home
      if (inAuthGroup) {
        console.log(`✅ Déjà connecté [${role}] -> Home`);
        if (role === 'CONDUCTEUR') {
          router.replace('/conducteur-dashboard');
        } else if (role === 'CHAUFFEUR') {
          router.replace('/chauffeur-dashboard');
        } else {
          router.replace('/(tabs)/home');
        }
        return;
      }

      // Aiguillage par rôle pour les dashboards
      if (role === 'CONDUCTEUR' && rootSegment!== 'conducteur-dashboard') {
        if (inTabsGroup) { // Évite boucle si déjà sur dashboard
          router.replace('/conducteur-dashboard');
        }
      }
      else if (role === 'CHAUFFEUR' && rootSegment!== 'chauffeur-dashboard') {
        if (inTabsGroup) {
          router.replace('/chauffeur-dashboard');
        }
      }
    }
  }, [isAuthenticated, user, segments, isLoading, navigationState?.key]);

  return (
    <QueryClientProvider client={queryClient}>
      <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" options={{ presentation: 'modal' }} />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="conducteur-dashboard" options={{ gestureEnabled: false }} />
        <Stack.Screen name="chauffeur-dashboard" options={{ gestureEnabled: false }} />
        
      </Stack>
    </QueryClientProvider>
  );
}