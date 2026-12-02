/**
 * MESSAY — checkout GeniusPay / design validé.
 * L'intention de paiement suit exclusivement une réservation serveur confirmée.
 * Journal local par compte et réservation ; aucun retry automatique après un résultat incertain.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import api from '../src/services/api';
import { useAuthStore } from '../src/store/authStore';

type Json = Record<string, unknown>;
type Phase = 'intent-requested' | 'intent-confirmed' | 'checkout-requested' | 'checkout-created' | 'review';
type Journal = { reservationId: string; intentId?: string; amount?: number; checkoutUrl?: string; phase: Phase };
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ENABLED = process.env.EXPO_PUBLIC_MESSAY_PAYMENT_MODE === 'production' &&
  process.env.EXPO_PUBLIC_MESSAY_LIVE_CHECKOUT_ENABLED === 'true';
const validUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
const isObject = (v: unknown): v is Json => v !== null && typeof v === 'object' && !Array.isArray(v);
const one = (v: string | string[] | undefined): string => typeof v === 'string' ? v.trim() : '';
const xof = (amount: number): string => `${amount.toLocaleString('fr-FR')} FCFA`;

function trustedCheckoutUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 2048) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && u.hostname === 'geniuspay.ci' &&
      /^\/checkout\/[A-Za-z0-9_-]+$/.test(u.pathname) &&
      !u.search && !u.hash && !u.username && !u.password;
  } catch { return false; }
}
function msg(e: unknown): string {
  if (isObject(e) && isObject(e.response) && isObject(e.response.data)) {
    const data = e.response.data;
    if (typeof data.message === 'string' && data.message.length < 200) return data.message;
    if (typeof data.code === 'string') return `Service indisponible (${data.code}).`;
  }
  return e instanceof Error && /^[A-Z_]+$/.test(e.message)
    ? 'Réponse serveur à vérifier. Ne recommencez pas le paiement.'
    : 'Service momentanément indisponible. Vérifiez votre dossier avant une nouvelle tentative.';
}
export default function Checkout() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const reservationId = one(params.reservation_id ?? params.reservationId);
  const passengerName = one(params.passenger_name ?? params.nom);
  const passengerPhone = one(params.passenger_phone ?? params.phone);
  const userId = useAuthStore(state => state.user?.id ?? null);
  const key = validUuid(userId) && validUuid(reservationId)
    ? `messay:geniuspay:reservation:v3:${userId}:${reservationId}` : null;
  const [journal, setJournal] = useState<Journal | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState('Le montant officiel sera calculé par MESSAY.');
  const [issued, setIssued] = useState(false);
  const [journalBlocked, setJournalBlocked] = useState(false);
  const busyRef = useRef(false);
  const guard = () => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    return true;
  };
  const release = () => { busyRef.current = false; setBusy(false); };

  const save = useCallback(async (j: Journal) => {
    if (!key || !userId || useAuthStore.getState().user?.id !== userId)
      throw new Error('Session utilisateur modifiée.');
    await AsyncStorage.setItem(key, JSON.stringify(j));
    setJournal(j);
  }, [key, userId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setJournal(null);
    setIssued(false);
    setJournalBlocked(false);
    (async () => {
      if (!key) {
        if (active) { setInfo('Connectez-vous et choisissez une réservation valide.'); setLoading(false); }
        return;
      }
      try {
        const saved = await AsyncStorage.getItem(key);
        if (!active) return;
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (!isObject(parsed) || parsed.reservationId !== reservationId ||
              !['intent-requested', 'intent-confirmed', 'checkout-requested', 'checkout-created', 'review'].includes(String(parsed.phase)) ||
              (parsed.intentId !== undefined && !validUuid(parsed.intentId))) {
            setJournalBlocked(true);
            setInfo('Dossier local incohérent : contactez le support avant de payer.');
          } else {
            const j = parsed as Journal;
            setJournal(j);
            setInfo(j.intentId
              ? 'Session de paiement retrouvée. Vérifiez son statut avant toute autre action.'
              : 'Une demande a déjà été envoyée. Ne la renouvelez pas avant vérification.');
          }
        }
      } catch {
        if (active) { setJournalBlocked(true); setInfo('Journal local indisponible : paiement bloqué par sécurité.'); }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [key, reservationId]);

  async function prepare(): Promise<void> {
    if (!ENABLED || loading || journalBlocked || busyRef.current || journal || !key ||
        !validUuid(reservationId) || passengerName.length < 3 || passengerPhone.length < 8) {
      Alert.alert('Paiement indisponible', 'Une réservation valide, un compte connecté et les validations de production sont requis.');
      return;
    }
    if (!guard()) return;
    try {
      // Journaliser AVANT le POST : une réponse réseau perdue ne doit pas
      // entraîner la création silencieuse d'une seconde intention.
      await save({ reservationId, phase: 'intent-requested' });
      const res = await api.post<unknown>('/interurbain/mobile/paiement-intent', {
        reservation_id: reservationId,
        passenger_name: passengerName,
        passenger_phone: passengerPhone,
      });
      if (!isObject(res.data) || !validUuid(res.data.intent_id) ||
          typeof res.data.amount_xof !== 'number' ||
          !Number.isSafeInteger(res.data.amount_xof) ||
          res.data.amount_xof < 200 || res.data.currency !== 'XOF')
        throw new Error('INTENT_INVALIDE');
      await save({
        reservationId, intentId: res.data.intent_id,
        amount: res.data.amount_xof, phase: 'intent-confirmed',
      });
      setInfo('Montant officiel confirmé par MESSAY. Ouvrez GeniusPay pour payer.');
    } catch (e) {
      setJournalBlocked(true);
      setInfo(`${msg(e)} Ne créez pas une seconde intention sans rapprochement serveur.`);
    } finally { release(); }
  }

  async function openCheckout(): Promise<void> {
    if (!ENABLED || busyRef.current || !journal?.intentId ||
        journal.phase !== 'intent-confirmed' || !journal.amount) return;
    if (!guard()) return;
    try {
      await save({ ...journal, phase: 'checkout-requested' });
      const res = await api.post<unknown>('/interurbain/mobile/geniuspay-checkout', {
        intent_id: journal.intentId,
      });
      if (!isObject(res.data) || !trustedCheckoutUrl(res.data.checkout_url))
        throw new Error('CHECKOUT_INVALIDE');
      const next: Journal = {
        ...journal, phase: 'checkout-created',
        checkoutUrl: res.data.checkout_url,
      };
      await save(next);
      setInfo('Session GeniusPay créée. Le paiement reste en attente de vérification serveur.');
      await Linking.openURL(next.checkoutUrl!);
    } catch (e) {
      setInfo(`${msg(e)} Ne créez pas une seconde session de paiement.`);
    } finally { release(); }
  }

  async function verify(): Promise<void> {
    if (!journal?.intentId || busyRef.current || !ENABLED) return;
    if (!guard()) return;
    try {
      const res = await api.post<unknown>('/interurbain/mobile/geniuspay-status', {
        intent_id: journal.intentId,
      });
      if (!isObject(res.data) ||
          typeof res.data.paiement_confirme !== 'boolean' ||
          typeof res.data.billet_emis !== 'boolean')
        throw new Error('STATUT_INVALIDE');
      if (res.data.paiement_confirme === true && res.data.billet_emis === true &&
          validUuid(res.data.billet_id)) {
        setIssued(true);
        setInfo('Billet émis après vérification du paiement. Siège en attente d’attribution.');
      } else {
        await save({ ...journal, phase: 'review' });
        setInfo(res.data.paiement_confirme === true
          ? 'Paiement confirmé, émission du billet en cours.'
          : 'Paiement non confirmé ou en rapprochement. Ne payez pas une seconde fois.');
      }
    } catch (e) {
      setInfo(msg(e));
    } finally { release(); }
  }

  return (
    <View style={s.page}>
      <ScrollView contentContainerStyle={s.content}>
        <Pressable onPress={() => router.back()}><Text style={s.link}>‹ Retour</Text></Pressable>
        <Text style={s.heading}>Paiement interurbain</Text>
        <Text style={s.sub}>GeniusPay — paiement sécurisé</Text>
        <View style={s.card}>
          <Text style={s.label}>Compagnie</Text>
          <Text style={s.value}>{one(params.company) || 'À confirmer'}</Text>
          <Text style={s.label}>Trajet</Text>
          <Text style={s.value}>{one(params.depart) || 'Départ'} → {one(params.destination) || 'Destination'}</Text>
          <Text style={s.label}>Passager</Text>
          <Text style={s.value}>{passengerName || 'À confirmer'}</Text>
          <Text style={s.label}>Tarif officiel</Text>
          <Text style={s.amount}>{journal?.amount ? xof(journal.amount) : 'À vérifier par MESSAY'}</Text>
          <Text style={s.label}>Siège</Text>
          <Text style={s.value}>Attribué par la compagnie après paiement confirmé</Text>
          {issued && <View>
            <Text style={s.confirm}>Billet confirmé · Siège en attente d’attribution</Text>
            <Pressable style={s.button} onPress={() => router.replace('/mes-tickets')}>
              <Text style={s.buttonText}>Voir mon billet</Text>
            </Pressable>
          </View>}
        </View>
        <View style={s.note}><Text style={s.message}>{info}</Text></View>
        {!ENABLED && <Text style={s.warning}>Les paiements GeniusPay LIVE sont actuellement désactivés. Aucun paiement ne peut être lancé depuis cet écran.</Text>}
        {loading && <ActivityIndicator color="#F97316" style={{ marginTop: 14 }} />}
        {!loading && !journal && <Pressable
          style={[s.button, (!ENABLED || busy || !key || journalBlocked) && s.disabled]}
          disabled={!ENABLED || busy || !key || journalBlocked} onPress={() => void prepare()}>
          <Text style={s.buttonText}>Vérifier le montant et réserver le paiement</Text>
        </Pressable>}
        {!loading && journal?.phase === 'intent-confirmed' && <Pressable
          style={[s.button, (!ENABLED || busy) && s.disabled]}
          disabled={!ENABLED || busy} onPress={() => void openCheckout()}>
          <Text style={s.buttonText}>Continuer vers GeniusPay</Text>
        </Pressable>}
        {!loading && journal?.checkoutUrl && trustedCheckoutUrl(journal.checkoutUrl) && !issued &&
          <Pressable style={s.secondary} disabled={!ENABLED || busy}
            onPress={() => void Linking.openURL(journal.checkoutUrl!)}>
            <Text style={s.link}>Rouvrir la même session GeniusPay</Text>
          </Pressable>}
        {!loading && journal?.intentId && !issued &&
          <Pressable style={s.secondary} disabled={!ENABLED || busy}
            onPress={() => void verify()}>
            <Text style={s.link}>Vérifier mon paiement</Text>
          </Pressable>}
        <Text style={s.disclaimer}>Un retour du prestataire n'est jamais une preuve de paiement. Le backend MESSAY confirme le paiement et émet le billet.</Text>
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  page:{flex:1,backgroundColor:'#F5F7FB'},content:{padding:22,paddingTop:55,paddingBottom:75},
  heading:{fontSize:26,fontWeight:'900',color:'#172439'},sub:{fontSize:14,color:'#64748B',marginTop:6,marginBottom:24},
  card:{padding:20,borderRadius:18,backgroundColor:'#fff',borderWidth:1,borderColor:'#E2E8F0'},
  label:{fontSize:12,color:'#64748B',marginTop:13,fontWeight:'700'},value:{fontSize:15,color:'#172439',marginTop:4,fontWeight:'700'},
  amount:{fontSize:22,color:'#F97316',fontWeight:'900',marginTop:4},confirm:{marginTop:15,color:'#166534',fontWeight:'700'},
  note:{marginTop:16,padding:15,borderRadius:12,backgroundColor:'#FFF7ED'},message:{color:'#92400E',lineHeight:22},
  warning:{color:'#92400E',marginTop:16,lineHeight:20},button:{marginTop:18,padding:16,backgroundColor:'#F97316',borderRadius:12,alignItems:'center'},
  disabled:{opacity:.45},buttonText:{color:'#fff',fontWeight:'800'},link:{color:'#EA580C',fontWeight:'700'},
  secondary:{padding:14,alignItems:'center',marginTop:8},disclaimer:{fontSize:12,color:'#64748B',marginTop:24,lineHeight:18},
});
