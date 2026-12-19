import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'react-native-qrcode-svg';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  assertDemoEnvironment,
  interurbainDemoApi,
  type DemoTicket,
} from '../src/services/interurbainDemoApi';

import { useAuthStore } from '../src/store/authStore';

const ORANGE = '#E95320';

const UUID =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const read = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value ?? '').trim();

export default function CheckoutDemo() {
  const router = useRouter();
  const epoch = useAuthStore(s => s.sessionEpoch);
  const owner = useAuthStore(s => s.user?.id);
  const authenticated = useAuthStore(s => s.isAuthenticated);
  const role = useAuthStore(s => s.user?.role);
  const tokenPresent = useAuthStore(s => Boolean(s.accessToken));
  const initialSession = useRef({ epoch, owner });
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const sessionMatches = () => {
    const s = useAuthStore.getState();
    return Boolean(initialSession.current.owner && s.isAuthenticated && s.accessToken &&
      s.user?.role === 'USER' && s.user.id === initialSession.current.owner &&
      s.sessionEpoch === initialSession.current.epoch);
  };
  const current = () => mounted.current && sessionMatches() &&
    initialReservation.current === latestReservation.current;

  const params = useLocalSearchParams<{
    reservation_id?: string;
    nom?: string;
    phone?: string;
    company?: string;
    depart?: string;
    destination?: string;
    date?: string;
    heure?: string;
    expire_le?: string;
    montant_indicatif_xof?: string;
  }>();

  const reservationId = read(params.reservation_id);
  const initialReservation = useRef(reservationId);
  const latestReservation = useRef(reservationId);
  latestReservation.current = reservationId;
  const passengerName = read(params.nom);
  const passengerPhone = read(params.phone)
    .replace(/[\s().-]/g, '');

  const [loading, setLoading] = useState(false);
  const [ticket, setTicket] = useState<DemoTicket | null>(null);
  const attempted = useRef(false);

  let allowed = false;

  try {
    assertDemoEnvironment();
    allowed = true;
  } catch {
    allowed = false;
  }

  const valid =
    allowed && authenticated && tokenPresent && role === 'USER' &&
    owner === initialSession.current.owner && epoch === initialSession.current.epoch &&
    sessionMatches() && initialReservation.current === reservationId &&
    /^\d{1,7}$/.test(read(params.montant_indicatif_xof)) &&
    Number(read(params.montant_indicatif_xof)) <= 2500000 &&
    UUID.test(reservationId) &&
    passengerName.length >= 2 &&
    passengerName.length <= 160 &&
    /^\+?[0-9]{8,15}$/.test(passengerPhone);

  const finalize = async () => {
    if (!valid || !current() || attempted.current || ticket) return;

    if (!(Date.parse(read(params.expire_le)) > Date.now())) {
      Alert.alert(
        'Reservation expiree',
        'Veuillez rechercher un nouveau depart.'
      );
      return;
    }

    attempted.current = true;
    setLoading(true);

    try {
      const result = await interurbainDemoApi.issueTicket(
        reservationId,
        passengerName,
        passengerPhone
      );

      if (!current()) return;
      setTicket(result);
    } catch {
      if (!current()) return;
      Alert.alert(
        'Confirmation indisponible',
        'Consultez Mes tickets avant toute nouvelle reservation. Aucun paiement reel effectue.'
      );
    } finally {
      if (current()) setLoading(false);
    }
  };

  if (!valid) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.content}>
          <Text style={styles.title}>
            Checkout DEMO indisponible
          </Text>
          <Text style={styles.description}>
            Environnement ou reservation invalide.
          </Text>
          <Pressable
            style={styles.button}
            onPress={() => router.back()}
          >
            <Text style={styles.buttonText}>Retour</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          onPress={() => router.back()}
          disabled={loading}
        >
          <Ionicons
            name="arrow-back"
            size={26}
            color={ORANGE}
          />
        </Pressable>

        <Text style={styles.title}>
          {ticket ? 'Billet DEMO confirme' : 'Paiement DEMO'}
        </Text>

        <View style={styles.warning}>
          <Text style={styles.warningText}>
            DEMONSTRATION - NON VALABLE POUR VOYAGER
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.company}>
            {read(params.company)}
          </Text>

          <Text style={styles.route}>
            {read(params.depart)} → {read(params.destination)}
          </Text>

          <Text style={styles.description}>
            {read(params.date)} - {read(params.heure)}
          </Text>

          <Text style={styles.description}>
            Passager : {passengerName}
          </Text>

          <Text style={styles.description}>Tarif indicatif réservé : {read(params.montant_indicatif_xof)} FCFA</Text>
          <Text style={styles.amount}>0 FCFA</Text>

          <Text style={styles.description}>
            Aucun montant ne sera debite.
          </Text>
        </View>

        {ticket ? (
          <View style={styles.card}>
            <Ionicons
              name="checkmark-circle"
              size={54}
              color="#15803D"
            />

            <Text style={styles.route}>
              Billet TEST genere
            </Text>

            <Text style={styles.description}>
              Reference : {ticket.id}
            </Text>

            <Text style={styles.description}>
              Tarif indicatif :
              {' '}{ticket.montant_indicatif_xof} FCFA
            </Text>

            <Text style={styles.description}>
              Siege en attente d'attribution
            </Text>

            <View style={{
              alignItems: 'center',
              padding: 16,
              backgroundColor: '#FFFFFF',
            }}>
              <QRCode
                value={ticket.qr_payload}
                size={210}
                ecl="H"
                backgroundColor="#FFFFFF"
                color="#101828"
              />
            </View>

            <Text style={styles.warningText}>
              QR CODE TEST - NON VALABLE POUR VOYAGER
            </Text>

            <Text selectable style={styles.qrPayload}>
              {ticket.qr_payload}
            </Text>
          </View>
        ) : (
          <Pressable
            style={[
              styles.button,
              loading && { opacity: 0.6 },
            ]}
            disabled={loading || attempted.current}
            onPress={finalize}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>
                Simuler le paiement
              </Text>
            )}
          </Pressable>
        )}

        <Pressable
          style={styles.secondaryButton}
          disabled={loading}
          onPress={() => router.replace('/mes-tickets')}
        >
          <Text style={styles.secondaryText}>
            Mes tickets
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  content: {
    padding: 22,
    gap: 18,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#17243E',
  },
  warning: {
    backgroundColor: '#FFF3E8',
    borderRadius: 14,
    padding: 15,
  },
  warningText: {
    color: '#9A3412',
    fontWeight: '800',
    fontSize: 12,
    textAlign: 'center',
  },
  card: {
    padding: 20,
    gap: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  company: {
    color: ORANGE,
    fontWeight: '800',
    fontSize: 16,
  },
  route: {
    fontSize: 20,
    fontWeight: '800',
    color: '#17243E',
  },
  description: {
    fontSize: 14,
    color: '#64748B',
    lineHeight: 21,
  },
  amount: {
    fontSize: 36,
    color: ORANGE,
    fontWeight: '900',
  },
  button: {
    backgroundColor: ORANGE,
    borderRadius: 15,
    padding: 18,
    alignItems: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  secondaryButton: {
    borderColor: ORANGE,
    borderWidth: 1,
    borderRadius: 15,
    padding: 16,
    alignItems: 'center',
  },
  secondaryText: {
    color: ORANGE,
    fontWeight: '700',
  },
  qrPayload: {
    fontSize: 12,
    color: '#17243E',
    padding: 12,
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
  },
});
