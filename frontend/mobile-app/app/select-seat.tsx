import { Redirect } from 'expo-router';

// Les sieges sont attribues par la compagnie, jamais simules par le client.
export default function SelectSeatScreen() {
  return <Redirect href="/buy-ticket" />;
}
