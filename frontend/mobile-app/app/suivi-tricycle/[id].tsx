import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, TouchableOpacity, AppState } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { useAuthStore } from '../../src/store/authStore';
import { courseService, type Course } from '../../src/services/courseService';

import { roadRouteService, type RoadRoute } from '../../src/services/roadRouteService';

function valid(lat: unknown, lng: unknown): boolean {
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}
export default function SuiviTricycleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user, accessToken, sessionEpoch } = useAuthStore();
  const courseId = typeof id === 'string' ? id : '';
  const owner = user?.role === 'USER' && accessToken ? user.id : null;
  const [snapshot, setSnapshot] = useState<{ owner: string; epoch: number; course: Course } | null>(null);
  const map = useRef<MapView>(null);
  const [route, setRoute] = useState<{key: string; value: RoadRoute} | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    setSnapshot(null); setError(false);
    if (!owner || !courseId) return;
    let alive = true, busy = false, generation = 0;
    const current = () => alive && useAuthStore.getState().user?.id === owner && useAuthStore.getState().user?.role === 'USER' && useAuthStore.getState().sessionEpoch === sessionEpoch && useAuthStore.getState().isAuthenticated;
    const refresh = async () => {
      if (!current() || busy || AppState.currentState !== 'active') return;
      busy = true;
      const revision = generation;
      try {
        const course = await courseService.getCourseById(courseId);
        if (!current() || revision !== generation || AppState.currentState !== 'active') return;
        if (course.id !== courseId || course.userId !== owner || !valid(course.departLatitude, course.departLongitude) || !valid(course.destinationLatitude, course.destinationLongitude)) throw new Error('Course invalide');
        setSnapshot({ owner, epoch: sessionEpoch, course }); setError(false);
      } catch { if (current() && revision === generation) { setSnapshot(null); setError(true); } }
      finally { busy = false; }
    };
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); else { generation++; setSnapshot(null); } });
    void refresh(); const timer = setInterval(() => { void refresh(); }, 4000);
    return () => { alive = false; clearInterval(timer); sub.remove(); };
  }, [owner, courseId, sessionEpoch]);
  const course = snapshot?.owner === owner && snapshot?.epoch === sessionEpoch && snapshot?.course.id === courseId ? snapshot.course : null;
  const active = course?.statut === 'ACCEPTEE' || course?.statut === 'EN_COURS';
  const position = active && course && course.conducteurId && valid(course.positionLiveLatitude, course.positionLiveLongitude) ? { latitude: course.positionLiveLatitude!, longitude: course.positionLiveLongitude! } : null;
  const target = course && active ? { latitude: course.statut === 'ACCEPTEE' ? course.departLatitude : course.destinationLatitude, longitude: course.statut === 'ACCEPTEE' ? course.departLongitude : course.destinationLongitude } : null;
  const routeKey = position && target && course ? JSON.stringify([sessionEpoch, owner, course.id, course.conducteurId, course.statut, target]) : '';
  const latest = useRef({ position, target });
  latest.current = { position, target };
  useEffect(() => {
    setRoute(null);
    if (!routeKey || !owner) return;
    let alive = true, busy = false;
    const controller = new AbortController();
    const refresh = async () => {
      const { position: from, target: to } = latest.current;
      if (!from || !to || busy || AppState.currentState !== 'active') return;
      busy = true;
      try {
        const value = await roadRouteService.getRoute(from, to, controller.signal);
        if (alive && useAuthStore.getState().sessionEpoch === sessionEpoch && useAuthStore.getState().isAuthenticated && AppState.currentState === 'active') setRoute({ key: routeKey, value });
      } catch { if (alive) setRoute(null); }
      finally { busy = false; }
    };
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 30000);
    return () => { alive = false; controller.abort(); clearInterval(timer); };
  }, [routeKey, owner, sessionEpoch]);
  const visibleRoute = routeKey && route?.key === routeKey ? route.value : null;
  const recenter = () => {
    if (!course) return;
    map.current?.fitToCoordinates([{ latitude: course.departLatitude, longitude: course.departLongitude }, { latitude: course.destinationLatitude, longitude: course.destinationLongitude }, ...(position ? [position] : [])], { edgePadding: { top: 50, right: 50, bottom: 50, left: 50 }, animated: true });
  };
  if (!owner || !courseId) return <View style={styles.center}><Text>Connexion passager et course requises.</Text></View>;
  if (!course) return <View style={styles.center}>{error ? <Text>Suivi indisponible. Nouvelle tentative automatique.</Text> : <ActivityIndicator />}</View>;
  return <View style={styles.container}>
    <MapView ref={map} onMapReady={recenter} key={course.id} style={styles.map} initialRegion={{ latitude: course.departLatitude, longitude: course.departLongitude, latitudeDelta: 0.08, longitudeDelta: 0.08 }}>
      <Marker coordinate={{ latitude: course.departLatitude, longitude: course.departLongitude }} title="Départ" />
      <Marker coordinate={{ latitude: course.destinationLatitude, longitude: course.destinationLongitude }} title="Destination" pinColor="orange" />
      {visibleRoute && <Polyline coordinates={visibleRoute.coordinates} strokeColor="#2563EB" strokeWidth={4} />}
      {position && <Marker coordinate={position} title="Dernière position du conducteur" pinColor="#2563EB" />}
    </MapView>
    <View style={styles.footer}>
      <Text style={styles.title}>Suivi de votre tricycle</Text>
      <Text>{course.statut === 'EN_ATTENTE' ? 'Recherche du conducteur' : course.statut === 'ACCEPTEE' ? 'Conducteur attribué' : course.statut === 'EN_COURS' ? 'Course en cours' : course.statut === 'TERMINEE' ? 'Course terminée' : 'Course annulée'}</Text>
      <Text>{course.departAdresse} → {course.destinationAdresse}</Text>
      {active && course.conducteur?.id === course.conducteurId && course.conducteur?.user && <Text>{course.conducteur.user.prenom} {course.conducteur.user.nom} • {course.conducteur.user.telephone} • {course.conducteur.tricycle?.modele} {course.conducteur.tricycle?.immatriculation}</Text>}
      {visibleRoute && <Text>Itinéraire estimé : {(visibleRoute.distanceMeters / 1000).toFixed(1)} km • {Math.ceil(visibleRoute.durationSeconds / 60)} min</Text>}
      <TouchableOpacity onPress={recenter}><Text style={styles.title}>Recentrer la carte</Text></TouchableOpacity>
      <Text>Tarif serveur : {course.prixFinal ?? course.prix} FCFA</Text>
      {active && <Text>{position ? 'Dernière position enregistrée • fraîcheur non vérifiée' : 'En attente du GPS conducteur'}</Text>}
      <TouchableOpacity onPress={() => router.replace('/(tabs)/home')}><Text style={styles.title}>Retour à l’accueil (sans annuler)</Text></TouchableOpacity>
    </View>
  </View>;
}
const styles = StyleSheet.create({ container: { flex: 1, backgroundColor: '#fff' }, map: { flex: 1 }, footer: { padding: 18, gap: 8, backgroundColor: '#fff' }, title: { fontSize: 18, fontWeight: '700', color: '#E95320' }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 } });
