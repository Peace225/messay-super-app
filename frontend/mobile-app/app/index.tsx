import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useAuthStore } from '../src/store/authStore';

export default function Index() {
  const isLoading = useAuthStore(state => state.isLoading);
  const isAuthenticated = useAuthStore(state => state.isAuthenticated);
  const user = useAuthStore(state => state.user);

  if (isLoading) {
    return (
      <View style={{
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#050810',
      }}>
        <ActivityIndicator size="large" color="#FF8C00" />
      </View>
    );
  }

  if (isAuthenticated && user) {
    return <Redirect href="/(tabs)/home" />;
  }

  return <Redirect href="/(auth)/register" />;
}
