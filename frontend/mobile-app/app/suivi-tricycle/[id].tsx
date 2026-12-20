import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, Animated, AppState, Easing, Image, Linking, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { useAuthStore } from '../../src/store/authStore';
import { courseService, type Course, type CourseActionResponse } from '../../src/services/courseService';

import api from '../../src/services/api';
import { roadRouteService, type RoadRoute, type RoadCoordinate } from '../../src/services/roadRouteService';

function valid(lat: unknown, lng: unknown): boolean {
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}
const ORANGE = '#F15B29';
const INK = '#182338';
const REASONS = [
  { code: 'ATTENTE_TROP_LONGUE', label: 'Temps d’attente trop long' },
  { code: 'CHANGEMENT_PROGRAMME', label: 'Changement de programme' },
  { code: 'ERREUR_DESTINATION', label: 'Erreur de départ ou de destination' },
  { code: 'AUTRE_TRANSPORT', label: 'J’ai trouvé un autre transport' },
  { code: 'CONDUCTEUR_TROP_LOIN', label: 'Conducteur trop éloigné' },
  { code: 'AUTRE', label: 'Autre motif' },
] as const;
type CancellationReason = typeof REASONS[number]['code'];
const reasonLabel = (comment: string | null | undefined) =>
  REASONS.find(item => comment === 'ANNULATION: ' + item.code)?.label;

const cleanAddress = (value: string) => value.replace(/^MESSAY-STAGING-TRICYCLE-TEST:\s*/i, '').trim();
const money = (value: number) => value.toLocaleString('fr-FR') + ' FCFA';

function sameSession(owner: string | null, epoch: number) {
  const auth = useAuthStore.getState();
  return !!owner && auth.isAuthenticated && !!auth.accessToken && auth.user?.id === owner && auth.user?.role === 'USER' && auth.sessionEpoch === epoch;
}

// Interpolation visuelle entre deux positions reçues, jamais d'extrapolation.
function useSmoothPosition(position: RoadCoordinate | null, key: string, reduceMotion: boolean) {
  const previous = useRef<{key: string; point: RoadCoordinate} | null>(null);
  const [displayed, setDisplayed] = useState<{key: string; point: RoadCoordinate} | null>(null);
  const lat = position?.latitude, lng = position?.longitude;
  useEffect(() => {
    if (lat === undefined || lng === undefined || !key) {
      previous.current = null; setDisplayed(null); return;
    }
    const to = { latitude: lat, longitude: lng };
    const last = previous.current;
    const from = last && last.key === key ? last.point : null;
    const publish = (point: RoadCoordinate) => { const next = { key, point }; previous.current = next; setDisplayed(next); };
    if (!from || reduceMotion || (from.latitude === lat && from.longitude === lng)) {
      publish(to); return;
    }
    const begun = Date.now();
    const timer = setInterval(() => {
      const t = Math.min(1, (Date.now() - begun) / 700);
      const k = 1 - Math.pow(1-t, 3);
      publish({ latitude: from.latitude+(lat-from.latitude)*k, longitude: from.longitude+(lng-from.longitude)*k });
      if (t === 1) clearInterval(timer);
    }, 40);
    return () => clearInterval(timer);
  }, [key, lat, lng, reduceMotion]);
  return position && displayed?.key === key ? displayed.point : position;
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
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState<CancellationReason | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelMessage, setCancelMessage] = useState('');
  const cancelRequest = useRef<symbol | null>(null);
  const refreshRevision = useRef(0);
  const screenIdentity = JSON.stringify([owner, sessionEpoch, courseId]);
  const currentIdentity = useRef(screenIdentity);
  currentIdentity.current = screenIdentity;
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; cancelRequest.current = null; };
  }, []);
  useEffect(() => {
    cancelRequest.current = null;
    refreshRevision.current++;
    setCancelOpen(false); setReason(null); setCancelBusy(false); setCancelMessage('');
    return () => { cancelRequest.current = null; refreshRevision.current++; };
  }, [screenIdentity]);
  const [reduceMotion, setReduceMotion] = useState(true);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const panelAnim = useRef(new Animated.Value(1)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (alive) setReduceMotion(value); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { alive = false; sub.remove(); };
  }, []);
  useEffect(() => {
    setSnapshot(null); setError(false);
    if (!owner || !courseId) return;
    let alive = true, busy = false, generation = 0;
    const current = () => alive && sameSession(owner, sessionEpoch);
    const refresh = async () => {
      if (!current() || busy || cancelRequest.current || AppState.currentState !== 'active') return;
      busy = true;
      const revision = generation;
      const requestRevision = refreshRevision.current;
      try {
        const course = await courseService.getCourseById(courseId);
        if (!current() || revision !== generation || requestRevision !== refreshRevision.current || AppState.currentState !== 'active') return;
        if (course.id !== courseId || course.userId !== owner || !['EN_ATTENTE','ACCEPTEE','EN_COURS','TERMINEE','ANNULEE'].includes(course.statut) || !valid(course.departLatitude, course.departLongitude) || !valid(course.destinationLatitude, course.destinationLongitude)) throw new Error('Course invalide');
        setSnapshot({ owner, epoch: sessionEpoch, course }); setError(false);
        setCancelMessage(previous => previous.startsWith('Annulation non confirmée.')
          ? (course.statut === 'ANNULEE' && !reasonLabel(course.commentaire) ? 'Course annulée. Le motif n’a pas été confirmé.' : '')
          : previous);
      } catch { if (current() && revision === generation && requestRevision === refreshRevision.current) { setSnapshot(null); setError(true); } }
      finally { busy = false; }
    };
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); else { generation++; setSnapshot(null); } });
    void refresh(); const timer = setInterval(() => { void refresh(); }, 4000);
    return () => { alive = false; clearInterval(timer); sub.remove(); };
  }, [owner, courseId, sessionEpoch]);
  const course = snapshot?.owner === owner && snapshot?.epoch === sessionEpoch && snapshot?.course.id === courseId ? snapshot.course : null;
  const active = course?.statut === 'ACCEPTEE' || course?.statut === 'EN_COURS';
  const position = active && course && course.conducteurId && valid(course.positionLiveLatitude, course.positionLiveLongitude) ? { latitude: course.positionLiveLatitude!, longitude: course.positionLiveLongitude! } : null;
  const driverKey = position && course ? JSON.stringify([owner, sessionEpoch, course.id, course.conducteurId]) : '';
  const animatedDriver = useSmoothPosition(position, driverKey, reduceMotion);
  const pending = course?.statut === 'EN_ATTENTE';
  const approaching = course?.statut === 'ACCEPTEE';
  const travelling = course?.statut === 'EN_COURS';
  const canCancel = Boolean(pending || approaching);
  useEffect(() => {
    if (!canCancel && !cancelBusy) { setCancelOpen(false); setReason(null); }
  }, [canCancel, cancelBusy]);
  const routeFrom = course && (pending || active) ? (position ?? { latitude: course.departLatitude, longitude: course.departLongitude }) : null;
  const target = course && (pending || active) ? { latitude: approaching && position ? course.departLatitude : course.destinationLatitude, longitude: approaching && position ? course.departLongitude : course.destinationLongitude } : null;
  const driverRoute = Boolean(position && active);
  const routeKey = routeFrom && target && course ? JSON.stringify([owner, sessionEpoch, course.id, course.conducteurId, course.statut, driverRoute, target, driverRoute ? null : routeFrom]) : '';
  const latest = useRef({ position: routeFrom, target });
  latest.current = { position: routeFrom, target };
  useEffect(() => {
    setRoute(null);
    if (!routeKey || !owner) return;
    let alive = true, busy = false, planned = false;
    const controller = new AbortController();
    const refresh = async () => {
      const { position: from, target: to } = latest.current;
      if (!from || !to || busy || (!driverRoute && planned) || !sameSession(owner, sessionEpoch) || AppState.currentState !== 'active') return;
      busy = true;
      try {
        const value = await roadRouteService.getRoute(from, to, controller.signal);
        if (alive && sameSession(owner, sessionEpoch) && AppState.currentState === 'active') { setRoute({ key: routeKey, value }); planned = true; }
      } catch { if (alive) setRoute(null); }
      finally { busy = false; }
    };
    void refresh();
    const timer = setInterval(() => { void refresh(); }, driverRoute ? 30000 : 60000);
    return () => { alive = false; controller.abort(); if (timer) clearInterval(timer); };
  }, [routeKey, owner, sessionEpoch, driverRoute]);
  const visibleRoute = routeKey && route?.key === routeKey ? route.value : null;
  const status = course?.statut;
  useEffect(() => {
    if (!status || reduceMotion) { panelAnim.setValue(1); return; }
    panelAnim.setValue(0);
    const animation = Animated.timing(panelAnim, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [status, panelAnim, reduceMotion]);
  useEffect(() => {
    if (!pending || reduceMotion) { pulse.setValue(1); return; }
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.13, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    animation.start();
    return () => { animation.stop(); pulse.setValue(1); };
  }, [pending, pulse, reduceMotion]);

  const recenter = () => {
    if (!course) return;
    const points = [
      { latitude: course.departLatitude, longitude: course.departLongitude },
      ...(approaching && position ? [] : [{ latitude: course.destinationLatitude, longitude: course.destinationLongitude }]),
      ...(position ? [position] : []),
      ...(visibleRoute?.coordinates.filter((_, i, all) => i % Math.max(1, Math.ceil(all.length / 80)) === 0) ?? []),
    ];
    map.current?.fitToCoordinates(points, { edgePadding: { top: insets.top + 90, right: 50, bottom: 60, left: 50 }, animated: !reduceMotion });
  };

  const fitLatest = useRef(recenter);
  fitLatest.current = recenter;
  const routeAvailable = Boolean(visibleRoute);
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => fitLatest.current(), 160);
    return () => clearTimeout(timer);
  }, [status, driverKey, routeAvailable]);

  const confirmCancel = async () => {
    if (!course || !owner || !canCancel || !reason || cancelRequest.current ||
        !sameSession(owner, sessionEpoch) || AppState.currentState !== 'active') return;
    const request = Symbol('cancel');
    cancelRequest.current = request;
    refreshRevision.current++;
    setCancelBusy(true); setCancelMessage('');
    const current = () => mounted.current && currentIdentity.current === screenIdentity &&
      cancelRequest.current === request && sameSession(owner, sessionEpoch);
    try {
      const response = await api.patch<CourseActionResponse>(
        '/courses/' + encodeURIComponent(courseId) + '/annuler', { motif: reason },
        { timeout: 30000 }
      );
      const confirmed = response.data?.course;
      if (!confirmed || response.status !== 200 || confirmed.id !== courseId ||
          confirmed.userId !== owner || confirmed.statut !== 'ANNULEE' ||
          !valid(confirmed.departLatitude, confirmed.departLongitude) ||
          !valid(confirmed.destinationLatitude, confirmed.destinationLongitude)) {
        throw new Error('Annulation non confirmée');
      }
      if (!current()) return;
      setCancelOpen(false);
      if (AppState.currentState === 'active') {
        setSnapshot({ owner, epoch: sessionEpoch, course: confirmed });
        setError(false);
        if (confirmed.commentaire !== 'ANNULATION: ' + reason) {
          setCancelMessage('Course annulée. L’enregistrement du motif n’a pas été confirmé par le serveur.');
        }
      }
    } catch {
      if (!current()) return;
      setCancelOpen(false);
      setSnapshot(null);
      setError(true);
      setCancelMessage('Annulation non confirmée. Vérification automatique du statut en cours. Ne commandez pas une nouvelle course pour le moment.');
    } finally {
      if (current()) {
        refreshRevision.current++;
        cancelRequest.current = null;
        setCancelBusy(false);
      }
    }
  };

  // Quitter l'écran ne réalise aucune mutation de la course.
  const leave = () => {
    if (cancelRequest.current) return;
    router.dismissTo('/(tabs)/home');
  };

  if (!owner || !courseId || !course) return (
    <View style={[styles.center, { paddingTop: insets.top + 24 }]}>
      {owner && courseId && !error ? <ActivityIndicator color={ORANGE} size="large" /> : <Ionicons name="alert-circle-outline" size={32} color={ORANGE} />}
      <Text style={styles.loadingTitle}>{!owner || !courseId ? 'Connexion requise' : error ? 'Suivi indisponible' : 'Chargement de votre course'}</Text>
      {error && <Text style={styles.sub}>Nouvelle tentative automatique.</Text>}
      {!!cancelMessage && <Text style={styles.cancelNotice}>{cancelMessage}</Text>}
      <TouchableOpacity disabled={cancelBusy} onPress={leave} style={styles.loadingBack}><Text style={styles.link}>Retour à l’accueil</Text></TouchableOpacity>
    </View>
  );

  const completed = status === 'TERMINEE';
  const cancelled = status === 'ANNULEE';
  const savedReason = cancelled ? reasonLabel(course.commentaire) : undefined;
  const title = pending ? 'Recherche en cours' : approaching ? 'Votre conducteur arrive' : travelling ? 'Vous êtes en route' : completed ? 'Course terminée' : 'Course annulée';
  const subtitle = pending ? 'Nous recherchons un conducteur disponible.' : approaching ? (position ? 'Dernière position reçue du conducteur.' : 'En attente de sa position GPS.') : travelling ? (position ? 'Dernière position GPS du tricycle.' : 'En attente de la position GPS.') : completed ? 'Merci d’avoir voyagé avec MESSAY.' : 'Votre annulation est confirmée.';
  const driver = active && course.conducteur?.id === course.conducteurId && course.conducteur?.user ? course.conducteur : null;
  const driverName = driver ? [driver.user.prenom, driver.user.nom].filter(Boolean).join(' ').trim() : '';
  const rawPhone = driver?.user.telephone;
  const phone = typeof rawPhone === 'string' ? rawPhone.replace(/[^+0-9]/g, '') : '';
  const callable = /^(\+)?[0-9]{8,15}$/.test(phone);
  const steps = ['Demande', 'Conducteur', 'Trajet', 'Arrivée'];
  const currentStep = pending ? 0 : approaching ? 1 : travelling ? 2 : completed ? 3 : -1;
  return (
    <View style={styles.container}>
      <View style={styles.mapArea}>
        <MapView ref={map} onMapReady={recenter} key={course.id} style={StyleSheet.absoluteFill}
          userInterfaceStyle="light" initialRegion={{ latitude: course.departLatitude, longitude: course.departLongitude, latitudeDelta: 0.08, longitudeDelta: 0.08 }}>
          {visibleRoute && <Polyline coordinates={visibleRoute.coordinates} strokeColor="#FFF" strokeWidth={10} />}
          {visibleRoute && <Polyline coordinates={visibleRoute.coordinates} strokeColor={ORANGE} strokeWidth={5} />}
          <Marker coordinate={{ latitude: course.departLatitude, longitude: course.departLongitude }} title="Départ" anchor={{ x: 0.5, y: 0.5 }}>
            <View style={styles.pickupDot}><View style={styles.pickupCore}/></View>
          </Marker>
          {!(approaching && position) && <Marker coordinate={{ latitude: course.destinationLatitude, longitude: course.destinationLongitude }} title="Destination" pinColor={ORANGE} />}
          {animatedDriver && <Marker coordinate={animatedDriver} title="Dernière position du conducteur" anchor={{x: 0.5, y: 0.5}}>
            <View style={styles.driverMarker}><Image source={require('../../assets/images/tricycle.png')} style={styles.driverVehicle} resizeMode="contain"/></View>
          </Marker>}
        </MapView>
        <View style={[styles.mapTop, { top: insets.top + 10 }]} pointerEvents="box-none">
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quitter le suivi" onPress={leave} style={styles.roundButton}><Ionicons name="arrow-back" size={23} color={INK}/></TouchableOpacity>
          <View style={styles.mapBadge}><View style={[styles.statusDot, {backgroundColor: cancelled ? '#94A3B8' : ORANGE}]}/><Text style={styles.mapBadgeText}>{driverRoute ? 'Position du conducteur' : 'Votre trajet'}</Text></View>
        </View>
        <View style={styles.mapBottom} pointerEvents="box-none">
          {visibleRoute && <View style={styles.routePill}><Ionicons name="navigate-outline" size={17} color={ORANGE}/><Text style={styles.routePillText}>{driverRoute && approaching ? 'Approche' : 'Trajet prévu'} · {Math.ceil(visibleRoute.durationSeconds/60)} min est.</Text></View>}
          <TouchableOpacity accessibilityLabel="Recentrer la carte" accessibilityRole="button" style={styles.roundButton} onPress={recenter}><Ionicons name="locate" size={24} color={INK}/></TouchableOpacity>
        </View>
      </View>
      <Animated.View style={[styles.panel, { maxHeight: height * 0.58, paddingBottom: Math.max(insets.bottom, 12), opacity: panelAnim.interpolate({ inputRange: [0,1], outputRange: [0.6,1] }), transform: [{ translateY: panelAnim.interpolate({inputRange:[0,1],outputRange:[18,0]}) }] }]}>
        <ScrollView style={styles.panelScroll} contentContainerStyle={styles.panelContent} showsVerticalScrollIndicator={false}>
          <View style={styles.headingRow}>
            <Animated.View style={[styles.statusIcon, {transform:[{scale:pulse}]}]}><Ionicons name={pending ? 'radio-outline' : completed ? 'checkmark-circle-outline' : cancelled ? 'close-circle-outline' : 'navigate-outline'} size={27} color={ORANGE}/></Animated.View>
            <View style={styles.headingText}><Text style={styles.title}>{title}</Text><Text style={styles.sub}>{subtitle}</Text></View>
          </View>
          {!cancelled && <View style={styles.steps}>{steps.map((step,i) => (
            <View key={step} style={styles.step}><View style={[styles.stepLine, i <= currentStep && styles.stepLineActive]} /><Text style={[styles.stepText, i === currentStep && styles.stepTextActive]}>{step}</Text></View>
          ))}</View>}
          {driver && <View style={styles.driverCard}>
            <View style={styles.avatar}><Ionicons name="person" color={ORANGE} size={23}/></View>
            <View style={styles.driverText}>
              <Text style={styles.driverRole}>Votre conducteur</Text>
              <Text style={styles.driverName}>{driverName || 'Conducteur attribué'}</Text>
              <Text selectable={callable} style={callable ? styles.driverPhone : styles.sub}>{callable ? phone : 'Téléphone indisponible'}</Text>
              <Text style={styles.sub}>{[driver.tricycle?.modele, driver.tricycle?.immatriculation].filter(Boolean).join(' · ') || 'Tricycle'}</Text>
            </View>
            {callable && <TouchableOpacity accessibilityLabel={'Appeler le conducteur au ' + phone} accessibilityRole="button" style={styles.callButton} onPress={() => void Linking.openURL('tel:' + phone).catch(() => Alert.alert('Appel indisponible'))}><Ionicons name="call-outline" color={ORANGE} size={21}/></TouchableOpacity>}
          </View>}
          {active && !driver && <Text style={styles.sub}>Informations du conducteur en cours de chargement.</Text>}
          <View style={styles.addressCard}>
            <View style={styles.addressIcons}><View style={styles.smallPickup}/><View style={styles.addressLine}/><Ionicons name="location" size={19} color={ORANGE}/></View>
            <View style={styles.addresses}><View><Text style={styles.addressLabel}>Départ</Text><Text numberOfLines={2} style={styles.address}>{cleanAddress(course.departAdresse)}</Text></View><View style={styles.addressDivider}/><View><Text style={styles.addressLabel}>Destination</Text><Text numberOfLines={2} style={styles.address}>{cleanAddress(course.destinationAdresse)}</Text></View></View>
          </View>
          {visibleRoute && <Text style={styles.distance}>{driverRoute && approaching ? 'Conducteur → départ' : 'Itinéraire'} · {(visibleRoute.distanceMeters/1000).toFixed(1)} km · {Math.ceil(visibleRoute.durationSeconds/60)} min estimées</Text>}
          {!visibleRoute && !cancelled && !completed && <Text style={styles.distance}>Tracé routier en attente</Text>}
        </ScrollView>
        <View style={styles.actions}>
          {!cancelled && <View style={styles.priceRow}><Text style={styles.priceLabel}>Prix de la course</Text><Text style={styles.price}>{money(course.prixFinal ?? course.prix)}</Text></View>}
          {savedReason && <Text style={styles.savedReason}>Motif : {savedReason}</Text>}
          {!!cancelMessage && !(cancelled && savedReason) && <Text style={styles.cancelNotice}>{cancelMessage}</Text>}
          {canCancel ? <>
            <TouchableOpacity accessibilityRole="button" style={styles.cancelButton} disabled={cancelBusy} onPress={() => { setReason(null); setCancelOpen(true); }}>
              <Ionicons name="close-circle-outline" size={21} color="#B93821"/>
              <Text style={styles.cancelText}>Annuler la course</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" disabled={cancelBusy} style={styles.leaveButton} onPress={leave}>
              <Text style={styles.leaveText}>Quitter le suivi sans annuler</Text>
            </TouchableOpacity>
          </> : <TouchableOpacity accessibilityRole="button" style={styles.primary} onPress={leave}><Text style={styles.primaryText}>{active ? 'Quitter le suivi' : 'Retour à l’accueil'}</Text><Ionicons name="arrow-forward" color="#fff" size={19}/></TouchableOpacity>}
        </View>
      </Animated.View>
      <Modal visible={cancelOpen && (canCancel || cancelBusy)} transparent animationType={reduceMotion ? 'none' : 'slide'}
        onRequestClose={() => { if (!cancelBusy) setCancelOpen(false); }}>
        <View style={styles.modalBackdrop}>
          <TouchableOpacity style={StyleSheet.absoluteFill} accessibilityLabel="Fermer" disabled={cancelBusy} onPress={() => setCancelOpen(false)}/>
          <View style={[styles.cancelSheet, {paddingBottom: Math.max(insets.bottom, 18)}]}>
            <View style={styles.sheetHandle}/>
            <View style={styles.sheetHeading}>
              <Text style={styles.sheetTitle}>Pourquoi annuler ?</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Fermer" disabled={cancelBusy} onPress={() => setCancelOpen(false)} style={styles.sheetClose}><Ionicons name="close" color={INK} size={24}/></TouchableOpacity>
            </View>
            <Text style={styles.sub}>Sélectionnez un motif pour annuler votre demande.</Text>
            <ScrollView style={styles.reasonScroll} contentContainerStyle={styles.reasonList} showsVerticalScrollIndicator={false}>
              {REASONS.map(item => (
                <TouchableOpacity key={item.code} accessibilityRole="radio" accessibilityState={{checked: reason === item.code, disabled: cancelBusy}}
                  disabled={cancelBusy} onPress={() => setReason(item.code)} style={[styles.reasonRow, reason === item.code && styles.reasonSelected]}>
                  <Text style={[styles.reasonText, reason === item.code && styles.reasonTextSelected]}>{item.label}</Text>
                  <Ionicons name={reason === item.code ? 'radio-button-on' : 'radio-button-off'} size={22} color={reason === item.code ? ORANGE : '#94A3B8'}/>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity accessibilityRole="button" disabled={!reason || cancelBusy} onPress={() => void confirmCancel()}
              style={[styles.confirmButton, (!reason || cancelBusy) && styles.confirmDisabled]}>
              {cancelBusy ? <ActivityIndicator color="#fff"/> : <Text style={styles.primaryText}>Confirmer l’annulation</Text>}
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" disabled={cancelBusy} onPress={() => setCancelOpen(false)} style={styles.leaveButton}>
              <Text style={styles.leaveText}>Conserver ma course</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  loadingTitle: { fontSize: 18, fontWeight: '700', color: INK, textAlign: 'center' },
  loadingBack: { padding: 12 }, link: {color: ORANGE, fontWeight: '700'},
  mapArea: { flex: 1, backgroundColor: '#EAF0EB', minHeight: 130 },
  mapTop: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems:'center', gap: 10 },
  roundButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', shadowColor: '#162137', shadowOpacity: 0.13, shadowRadius: 10, shadowOffset: {width:0,height:4}, elevation: 4 },
  mapBadge: { backgroundColor:'#fff', borderRadius: 28, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11, gap: 8 },
  statusDot: { width:8, height:8, borderRadius:4 }, mapBadgeText: { fontSize:13, fontWeight:'700', color:INK },
  mapBottom: { position:'absolute', bottom:36, left:16, right:16, flexDirection:'row', alignItems:'center', justifyContent:'flex-end', gap:10 },
  routePill:{ marginRight:'auto', flexShrink:1, flexDirection:'row', alignItems:'center', gap:6, paddingVertical:10, paddingHorizontal:12, borderRadius:16, backgroundColor:'#fff' },
  routePillText:{ fontSize:12, fontWeight:'700', color:INK },
  pickupDot:{ width:24,height:24,borderRadius:12,backgroundColor:'#fff',borderWidth:3,borderColor:'#1F2937',justifyContent:'center',alignItems:'center' },
  pickupCore:{width:9,height:9,borderRadius:5,backgroundColor:'#1F2937'},
  driverMarker:{width:46,height:46,borderRadius:23,backgroundColor:'#fff',borderColor:ORANGE,borderWidth:3,justifyContent:'center',alignItems:'center',elevation:4},
  driverVehicle:{width:31,height:31},
  panel:{ marginTop:0, backgroundColor:'#fff', borderTopLeftRadius:28, borderTopRightRadius:28, paddingTop:19, shadowColor:'#172033', shadowOpacity:0.12, shadowRadius:18, shadowOffset:{width:0,height:-4}, elevation:8 },
  panelScroll:{ flexGrow:0, flexShrink:1 },
  panelContent:{ paddingHorizontal:20, paddingBottom:12, gap:14 },
  headingRow:{flexDirection:'row',alignItems:'center',gap:12},
  statusIcon:{width:48,height:48,borderRadius:18,backgroundColor:'#FFF0E8',alignItems:'center',justifyContent:'center'},
  headingText:{flex:1},
  title:{fontSize:22,fontWeight:'800',letterSpacing:-0.6,color:INK},
  sub:{fontSize:13,color:'#65748A',lineHeight:18,marginTop:2},
  steps:{flexDirection:'row',gap:5},
  step:{flex:1,gap:5}, stepLine:{height:4,borderRadius:3,backgroundColor:'#E8EDF2'},stepLineActive:{backgroundColor:ORANGE},
  stepText:{fontSize:10,color:'#748197',fontWeight:'600'},stepTextActive:{color:ORANGE,fontWeight:'800'},
  driverCard:{flexDirection:'row',gap:10,alignItems:'center',backgroundColor:'#F8FAFC',padding:11,borderRadius:16},
  avatar:{height:42,width:42,borderRadius:21,backgroundColor:'#FFF0E8',alignItems:'center',justifyContent:'center'},
  driverText:{flex:1,minWidth:0},driverName:{fontSize:16,fontWeight:'800',color:INK},
  driverRole:{fontSize:11,color:'#64748B',fontWeight:'600'},
  driverPhone:{fontSize:15,fontWeight:'700',color:ORANGE,marginTop:3},
  callButton:{width:42,height:42,borderRadius:21,alignItems:'center',justifyContent:'center',backgroundColor:'#fff'},
  addressCard:{flexDirection:'row',gap:12,borderRadius:16,borderWidth:1,borderColor:'#E7ECF1',padding:12},
  addressIcons:{width:22,alignItems:'center',justifyContent:'space-between',paddingVertical:7},
  smallPickup:{width:11,height:11,borderRadius:6,borderColor:INK,borderWidth:3,backgroundColor:'#fff'},
  addressLine:{width:1,flex:1,backgroundColor:'#CBD5E1',marginVertical:5},
  addresses:{flex:1,gap:8}, addressLabel:{color:'#748197',fontSize:10,fontWeight:'600'},address:{fontSize:15,fontWeight:'700',color:INK,marginTop:2},
  addressDivider:{height:1,backgroundColor:'#EEF1F5'},
  distance:{fontSize:12,color:'#65748A'},
  actions:{paddingHorizontal:20,paddingTop:10,borderTopWidth:1,borderTopColor:'#EEF1F5',gap:10},
  priceRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  priceLabel:{fontSize:14,fontWeight:'600',color:'#58677B'},price:{fontSize:24,fontWeight:'800',letterSpacing:-0.6,color:INK},
  primary:{height:49,borderRadius:15,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:10,backgroundColor:ORANGE},
  primaryText:{color:'#fff',fontWeight:'800',fontSize:15},
  cancelButton:{minHeight:48,borderWidth:1,borderColor:'#F3C7B9',backgroundColor:'#FFF6F2',borderRadius:15,flexDirection:'row',gap:8,alignItems:'center',justifyContent:'center'},
  cancelText:{color:'#B93821',fontSize:15,fontWeight:'800'},
  leaveButton:{minHeight:38,alignItems:'center',justifyContent:'center',paddingHorizontal:10},
  leaveText:{fontSize:13,fontWeight:'700',color:'#65748A',textAlign:'center'},
  savedReason:{color:INK,fontWeight:'600',fontSize:14},
  cancelNotice:{fontSize:13,lineHeight:19,color:'#B93821'},
  modalBackdrop:{flex:1,backgroundColor:'rgba(15,23,42,0.52)',justifyContent:'flex-end'},
  cancelSheet:{backgroundColor:'#fff',borderTopLeftRadius:28,borderTopRightRadius:28,paddingHorizontal:20,paddingTop:10,maxHeight:'88%',gap:12},
  sheetHandle:{alignSelf:'center',backgroundColor:'#CBD5E1',width:36,height:4,borderRadius:3},
  sheetHeading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  sheetTitle:{fontSize:23,color:INK,fontWeight:'800',flex:1},
  sheetClose:{width:38,height:38,borderRadius:19,backgroundColor:'#F1F5F9',alignItems:'center',justifyContent:'center'},
  reasonScroll:{flexGrow:0,flexShrink:1},
  reasonList:{gap:8,paddingVertical:2},
  reasonRow:{minHeight:48,padding:12,borderRadius:13,borderWidth:1,borderColor:'#E2E8F0',flexDirection:'row',alignItems:'center',gap:10},
  reasonSelected:{backgroundColor:'#FFF3EC',borderColor:ORANGE},
  reasonText:{fontSize:14,fontWeight:'600',color:INK,flex:1},
  reasonTextSelected:{color:'#C4471E',fontWeight:'800'},
  confirmButton:{minHeight:50,borderRadius:14,backgroundColor:ORANGE,alignItems:'center',justifyContent:'center'},
  confirmDisabled:{opacity:0.5},
});
