import MyTicketsScreen from '../src/screens/MyTicketsScreen';
import MyDemoTicketsScreen from '../src/screens/MyDemoTicketsScreen';
import { assertDemoEnvironment } from '../src/services/interurbainDemoApi';
import { View, Text } from 'react-native';

export default function MesTicketsRoute() {
  if (process.env.EXPO_PUBLIC_MESSAY_TARGET_ENV === 'staging') {
    try { assertDemoEnvironment(); } catch {
      return <View><Text>Configuration STAGING invalide.</Text></View>;
    }
    return <MyDemoTicketsScreen />;
  }
  return <MyTicketsScreen />;
}
