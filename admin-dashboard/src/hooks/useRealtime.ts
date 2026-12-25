import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';

// Connexion unique au serveur backend
const SOCKET_URL = (
  import.meta.env.VITE_SOCKET_URL?.trim() ||
  import.meta.env.VITE_API_URL?.trim() ||
  (import.meta.env.PROD
    ? 'https://messay-api.onrender.com/api'
    : 'http://127.0.0.1:5000/api')
)
  .replace(/\/api\/?$/, '')
  .replace(/\/+$/, '');

const socket = io(SOCKET_URL);

/**
 * Hook personnalisé pour écouter des événements temps réel
 * @param eventName Le nom de l'événement défini dans server.ts
 */
export function useRealtime(eventName: string) {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    // Écoute l'événement
    socket.on(eventName, (payload) => {
      setData(payload);
    });

    // Nettoyage à la destruction du composant
    return () => { 
      socket.off(eventName); 
    };
  }, [eventName]);

  return data;
}