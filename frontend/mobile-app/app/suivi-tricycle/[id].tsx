import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import MapView, { Marker, type Region } from 'react-native-maps';
import { io } from 'socket.io-client';
import { useAuthStore } from '../../src/store/authStore';
import api from '../../src/services/api';
import { courseService, type Course } from '../../src/services/courseService';

type GPS = { courseId: string; lat: number; lng: number; timestamp: string };
type LiveCourse = Course & {
  positionLiveLatitude?: number | null;
  positionLiveLongitude?: number | null;
};

export default function SuiviTricycleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, accessToken } = useAuthStore();
  const [course, setCourse] = useState<LiveCourse | null>(null);
  const [position, setPosition] = useState<GPS | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const mapRef = useRef<MapView>(null);
  const courseId = typeof id === 'string' ? id : '';
  const permitted = user?.role === 'USER' && Boolean(accessToken);

  useEffect(() => {
    if (!permitted || !courseId || !accessToken) return;
    let alive = true;
    const base = api.defaults.baseURL?.replace(/\/+$/, '').replace(/\/api\/?$/i, '');
    const socket = base ? io(base, { auth: { token: accessToken }, reconnection: true }) : null;

    const refresh = async () => {
      try {
        const result = await courseService.getCourseById(courseId) as LiveCourse;
        if (!alive) return;
        if (result.id !== courseId || result.userId !== user?.id) {
          setError('Cette course ne vous appartient pas.');
          return;
        }
        setCourse(result);
        if (result.statut === 'ACCEPTEE' || result.statut === 'EN_COURS') {
          if (typeof result.positionLiveLatitude === 'number' &&
              typeof result.positionLiveLongitude === 'number') {
            setPosition({ courseId, lat: result.positionLiveLatitude,
              lng: result.positionLiveLongitude, timestamp: new Date().toISOString() });
          }
        } else {
          setPosition(null);
        }
      } catch {
        if (alive) setError('Impossible de consulter le suivi de cette course.');
      }
    };
    const onGps = (event: GPS) => {
      if (!alive || event.courseId !== courseId ||
          !Number.isFinite(event.lat) || !Number.isFinite(event.lng) ||
          Math.abs(event.lat) > 90 || Math.abs(event.lng) > 180) return;
      setPosition(event);
      mapRef.current?.animateToRegion({ latitude: event.lat,
        longitude: event.lng, latitudeDelta: 0.012, longitudeDelta: 0.012 }, 600);
    };
    socket?.on('connect', () => {
      setConnected(true);
      socket.emit('join-course', { courseId });
      void refresh();
    });
    socket?.on('disconnect', () => setConnected(false));
    socket?.on('driver_location', onGps);
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 10000);
    return () => {
      alive = false;
      clearInterval(timer);
      socket?.emit('leave-course', { courseId });
      socket?.removeAllListeners();
      socket?.disconnect();
    };
  }, [accessToken, courseId, permitted, user?.id]);

  if (!permitted) return <View style={styles.center}><Text>Connexion passager requise.</Text></View>;
  if (!course) return <View style={styles.center}>
    {error ? <Text>{error}</Text> : <ActivityIndicator size="large" />}
  </View>;

  const region: Region = {
    latitude: position?.lat ?? course.departLatitude,
    longitude: position?.lng ?? course.departLongitude,
    latitudeDelta: 0.018,
    longitudeDelta: 0.018,
  };
  const active = course.statut === 'ACCEPTEE' || course.statut === 'EN_COURS';
  return <View style={styles.container}>
    <MapView ref={mapRef} style={styles.map} initialRegion={region}>
      <Marker coordinate={{ latitude: course.departLatitude, longitude: course.departLongitude }} title="Départ" />
      <Marker coordinate={{ latitude: course.destinationLatitude, longitude: course.destinationLongitude }} title="Destination" pinColor="orange" />
      {active && position && <Marker coordinate={{ latitude: position.lat, longitude: position.lng }} title="Tricycle MESSAY" pinColor="#FF6B35" />}
    </MapView>
    <View style={styles.footer}>
      <Text style={styles.title}>Suivi de votre tricycle</Text>
      <Text>Course : {course.statut.replace('_', ' ')}</Text>
      <Text>{!active ? 'Suivi indisponible hors course active'
        : position ? `Dernière position GPS • ${connected ? 'temps réel' : 'connexion interrompue'}`
          : 'En attente de la position du conducteur'}</Text>
      {error && <Text>{error}</Text>}
    </View>
  </View>;
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  map: { flex: 1 },
  footer: { padding: 18, gap: 7, backgroundColor: '#fff' },
  title: { fontSize: 19, fontWeight: '700', color: '#E95320' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
});
