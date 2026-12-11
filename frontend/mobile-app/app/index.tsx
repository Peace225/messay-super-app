import { ActivityIndicator, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuthStore } from '../src/store/authStore';

export default function Index() {
  const isLoading = useAuthStore(s => s.isLoading);
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  const user = useAuthStore(s => s.user);

  if (isLoading) {
    return (
      <View style={{
        flex: 1,
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
        <ActivityIndicator size="large" color="#FF6B35" />
      </View>
    );
  }

  if (!isAuthenticated || !user) {
    return <Redirect href="/(auth)/register" />;
  }

  if (user.role === 'CONDUCTEUR') {
    return <Redirect href="/conducteur-dashboard" />;
  }

  if (user.role === 'CHAUFFEUR') {
    return <Redirect href="/chauffeur-dashboard" />;
  }

  return <Redirect href="/(tabs)/home" />;
}
