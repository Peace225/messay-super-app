import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import api from '../src/services/api';

type JsonObject = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const isObject = (v: unknown): v is JsonObject => v !== null && typeof v === 'object' && !Array.isArray(v);
function stringParam(v: string | string[] | undefined): string { return typeof v === 'string' ? v.trim() : ''; }
function messageFor(error: unknown): string {
  if (isObject(error) && isObject(error.response) && isObject(error.response.data)) {
    const d = error.response.data;
    if (typeof d.message === 'string' && d.message.length < 200) return d.message;
    if (typeof d.code === 'string') return `Service indisponible (${d.code}).`;
  }
  return 'Le paiement est indisponible. Aucun billet n’a été émis. Réessayez plus tard.';
}
export default function Checkout() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [intentId, setIntentId] = useState<string | null>(null);
  const [amount, setAmount] = useState<number | null>(null);
  const [checkoutState, setCheckoutState] = useState<'idle' | 'initiated' | 'pending' | 'issued'>('idle');
  const reservationId = stringParam(params.reservation_id ?? params.reservationId);
  const passengerName = stringParam(params.passenger_name ?? params.nom);
  const passengerPhone = stringParam(params.passenger_phone ?? params.phone);
  const ready = useMemo(() => UUID.test(reservationId) && passengerName.length > 1 && passengerPhone.length > 3, [reservationId, passengerName, passengerPhone]);

  const commencerPaiement = useCallback(async () => {
    if (busy || intentId) return;
    if (!ready) {
      Alert.alert('Réservation requise', 'Le paiement nécessite une réservation temporaire confirmée par MESSAY. Aucun billet n’a été émis.');
      return;
    }
    setBusy(true);
    try {
      const i = await api.post<unknown>('/interurbain/mobile/paiement-intent', {
        reservation_id: reservationId,
        passenger_name: passengerName,
        passenger_phone: passengerPhone,
      });
      if (!isObject(i.data) || typeof i.data.intent_id !== 'string' || !UUID.test(i.data.intent_id) ||
          typeof i.data.amount_xof !== 'number' || !Number.isSafeInteger(i.data.amount_xof) || i.data.amount_xof < 200 ||
          i.data.currency !== 'XOF') throw new Error('REPONSE_INTENTION_INVALIDE');
      const id = i.data.intent_id;
      setIntentId(id);
      setAmount(i.data.amount_xof);
      const c = await api.post<unknown>('/interurbain/mobile/geniuspay-checkout', { intent_id: id });
      if (!isObject(c.data) || typeof c.data.checkout_url !== 'string') {
        setCheckoutState('pending');
        Alert.alert('Paiement à vérifier', 'La création du checkout est en cours de vérification. Ne recommencez pas le paiement.');
        return;
      }
      const url = c.data.checkout_url;
      // N'ouvrir que le checkout officiel, sans redirection vers un site arbitraire.
      const u = new URL(url);
      if (u.protocol !== 'https:' || u.hostname !== 'geniuspay.ci' || !/^\/checkout\/[A-Za-z0-9_-]+$/.test(u.pathname)) {
        throw new Error('URL_CHECKOUT_INVALIDE');
      }
      setCheckoutState('initiated');
      await Linking.openURL(url);
    } catch (error) {
      // Ne jamais relancer l'intention / checkout automatiquement après une réponse incertaine.
      if (intentId) setCheckoutState('pending');
      Alert.alert('Paiement non confirmé', messageFor(error));
    } finally {
      setBusy(false);
    }
  }, [busy, intentId, ready, reservationId, passengerName, passengerPhone]);

  const verifierStatut = useCallback(async () => {
    if (!intentId || busy) return;
    setBusy(true);
    try {
      const r = await api.post<unknown>('/interurbain/mobile/geniuspay-status', { intent_id: intentId });
      if (!isObject(r.data)) throw new Error('STATUT_INVALIDE');
      if (r.data.paiement_confirme === true && r.data.billet_emis === true &&
          typeof r.data.billet_id === 'string' && UUID.test(r.data.billet_id)) {
        setCheckoutState('issued');
        Alert.alert('Billet confirmé', 'Votre paiement a été vérifié et votre billet a été émis. Siège en attente d’attribution.', [
          { text: 'Mes tickets', onPress: () => router.replace('/mes-tickets') },
        ]);
        return;
      }
      setCheckoutState('pending');
      Alert.alert('Vérification en cours', 'Aucun billet confirmé pour le moment. Consultez de nouveau le statut après le traitement du paiement.');
    } catch (error) {
      Alert.alert('Statut indisponible', messageFor(error));
    } finally {
      setBusy(false);
    }
  }, [intentId, busy, router]);

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Paiement interurbain sécurisé</Text>
        <Text style={styles.subtitle}>Paiement exclusivement via GeniusPay. Le tarif et le billet sont validés par le serveur MESSAY.</Text>
        <View style={styles.card}>
          <Text style={styles.label}>Réservation</Text>
          <Text style={styles.value}>{UUID.test(reservationId) ? reservationId : 'Aucune réservation serveur valide'}</Text>
          <Text style={styles.label}>Passager</Text>
          <Text style={styles.value}>{passengerName || 'Non renseigné'}</Text>
          <Text style={styles.label}>Montant confirmé par MESSAY</Text>
          <Text style={styles.amount}>{amount === null ? 'À déterminer' : `${amount.toLocaleString('fr-FR')} FCFA`}</Text>
        </View>
        {!ready && <Text style={styles.warning}>Revenez à la réservation pour obtenir une réservation serveur valide avant de payer.</Text>}
        {intentId === null ? (
          <TouchableOpacity style={[styles.button, (!ready || busy) && styles.disabled]} disabled={!ready || busy} onPress={commencerPaiement}>
            {busy ? <ActivityIndicator color="white" /> : <Text style={styles.buttonText}>Continuer avec GeniusPay</Text>}
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={[styles.button, busy && styles.disabled]} disabled={busy} onPress={verifierStatut}>
            {busy ? <ActivityIndicator color="white" /> : <Text style={styles.buttonText}>Vérifier mon paiement</Text>}
          </TouchableOpacity>
        )}
        <Text style={styles.note}>{checkoutState === 'issued' ? 'Billet émis par le serveur.' : 'Un paiement lancé ou une page GeniusPay ouverte ne constitue pas une preuve de paiement. Aucun billet fictif ne sera généré.'}</Text>
        <TouchableOpacity onPress={() => router.back()}><Text style={styles.back}>Retour</Text></TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#FFF8F3' }, content: { padding: 20, gap: 14 },
  title: { fontSize: 23, fontWeight: '800', color: '#202124', marginTop: 16 },
  subtitle: { fontSize: 14, color: '#555' }, card: { backgroundColor: 'white', borderRadius: 16, padding: 18, gap: 8 },
  label: { fontSize: 12, fontWeight: '700', color: '#777' }, value: { color: '#333', fontSize: 14 },
  amount: { fontSize: 24, fontWeight: '800', color: '#F26A21' }, warning: { color: '#A33B16' },
  button: { backgroundColor: '#F26A21', paddingVertical: 16, borderRadius: 12, alignItems: 'center' },
  disabled: { opacity: 0.45 }, buttonText: { color: 'white', fontWeight: '800' },
  note: { color: '#555', fontSize: 13 }, back: { color: '#F26A21', textAlign: 'center', fontWeight: '700' },
});
