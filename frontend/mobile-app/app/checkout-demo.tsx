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
            Paiement indisponible
          </Text>
          <Text style={styles.description}>
            Votre réservation est invalide ou indisponible.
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
          {ticket ? 'Réservation confirmée' : 'Paiement sécurisé'}
        </Text>

        <Text style={styles.subtitle}>
          {ticket
            ? 'Retrouvez votre billet électronique ci-dessous.'
            : 'Finalisez votre réservation en toute sérénité.'}
        </Text>

        <View style={styles.warning}>
          <Ionicons
            name="information-circle-outline"
            size={26}
            color="#9A3412"
          />
          <View style={styles.warningContent}>
            <Text style={styles.warningTitle}>
              Mode test — MESSAY
            </Text>
            <Text style={styles.warningDescription}>
              Aucun débit réel. Billet non valable pour voyager.
            </Text>
          </View>
        </View>

        {!ticket && (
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

          <View style={styles.separator} />

          <Text style={styles.label}>PASSAGER</Text>
          <Text style={styles.passengerName}>
            {passengerName}
          </Text>

          <View style={styles.separator} />

          <View style={styles.priceRow}>
            <Text style={styles.description}>
              Tarif du billet
            </Text>
            <Text style={styles.priceValue}>
              {read(params.montant_indicatif_xof)} FCFA
            </Text>
          </View>

          <View style={styles.priceRow}>
            <Text style={styles.description}>
              Montant simulé
            </Text>
            <Text style={styles.priceValue}>
              {read(params.montant_indicatif_xof)} FCFA
            </Text>
          </View>

          <View style={styles.separator} />

          <Text style={styles.label}>
            MONTANT RÉELLEMENT DÉBITÉ
          </Text>

          <Text style={styles.amount}>0 FCFA</Text>

          <View style={styles.securityRow}>
            <Ionicons
              name="shield-checkmark-outline"
              size={20}
              color="#15803D"
            />
            <Text style={styles.securityText}>
              Aucun montant ne sera débité.
            </Text>
          </View>
        </View>
        )}

        {ticket ? (
          <View style={styles.electronicTicket}>

            <View style={styles.ticketBrand}>
              <View style={styles.ticketBrandContent}>
                <Text style={styles.brandName}>
                  MESSAY
                </Text>
                <Text style={styles.brandSubtitle}>
                  Transport interurbain
                </Text>
              </View>

              <Ionicons
                name="bus-outline"
                size={32}
                color="#FFFFFF"
              />
            </View>

            <View style={styles.ticketBody}>

              <View style={styles.confirmationRow}>
                <Ionicons
                  name="checkmark-circle"
                  size={25}
                  color="#15803D"
                />

                <Text style={styles.confirmationText}>
                  Réservation confirmée
                </Text>
              </View>

              <Text style={styles.company}>
                {read(params.company) || 'Transport interurbain'}
              </Text>

              <View style={styles.journeyRow}>
                <View style={styles.journeyColumn}>
                  <Text style={styles.label}>
                    DÉPART
                  </Text>
                  <Text style={styles.cityName}>
                    {read(params.depart) || 'Non renseigné'}
                  </Text>
                </View>

                <Ionicons
                  name="arrow-forward"
                  size={23}
                  color={ORANGE}
                />

                <View style={styles.journeyColumn}>
                  <Text style={styles.label}>
                    ARRIVÉE
                  </Text>
                  <Text style={styles.cityName}>
                    {read(params.destination) || 'Non renseignée'}
                  </Text>
                </View>
              </View>

              <View style={styles.separator} />

              <View style={styles.journeyRow}>
                <View style={styles.journeyColumn}>
                  <Text style={styles.label}>
                    DATE DU VOYAGE
                  </Text>
                  <Text style={styles.passengerName}>
                    {read(params.date) || 'Non renseignée'}
                  </Text>
                </View>

                <View style={styles.journeyColumn}>
                  <Text style={styles.label}>
                    HEURE DE DÉPART
                  </Text>
                  <Text style={styles.passengerName}>
                    {read(params.heure) || 'Non renseignée'}
                  </Text>
                </View>
              </View>

              <View style={styles.separator} />

              <Text style={styles.label}>
                PASSAGER
              </Text>

              <Text style={styles.passengerName}>
                {passengerName}
              </Text>

              <View style={styles.seatBox}>
                <Ionicons
                  name="time-outline"
                  size={19}
                  color="#64748B"
                />
                <Text style={styles.seatText}>
                  Siège en attente d’attribution
                </Text>
              </View>

              <View style={styles.separator} />

              <View style={styles.journeyRow}>
                <View style={styles.journeyColumn}>
                  <Text style={styles.label}>
                    TARIF INDICATIF
                  </Text>

                  <Text style={styles.ticketPrice}>
                    {ticket.montant_indicatif_xof.toLocaleString('fr-FR')}
                    {' FCFA'}
                  </Text>
                </View>

                <View style={styles.journeyColumn}>
                  <Text style={styles.label}>
                    DÉBIT RÉEL
                  </Text>

                  <Text style={styles.zeroDebit}>
                    {ticket.montant_paye_xof} FCFA
                  </Text>
                </View>
              </View>

              <View style={styles.separator} />

              <View style={styles.qrBox}>
                <QRCode
                  value={ticket.qr_payload}
                  size={210}
                  ecl="H"
                  backgroundColor="#FFFFFF"
                  color="#101828"
                />
              </View>

              <Text style={styles.qrCaption}>
                Votre billet électronique
              </Text>

              <Text style={styles.label}>
                RÉFÉRENCE DU BILLET
              </Text>

              <Text selectable style={styles.reference}>
                {ticket.id}
              </Text>

              <View style={styles.ticketWarning}>
                <Ionicons
                  name="information-circle-outline"
                  size={23}
                  color="#9A3412"
                />

                <Text style={styles.ticketWarningText}>
                  MODE TEST — NON VALABLE POUR VOYAGER
                </Text>
              </View>

            </View>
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
                Confirmer le paiement simulé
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
            {ticket ? 'Retrouver mes billets' : 'Mes billets'}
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
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    lineHeight: 21,
    marginTop: -10,
  },
  warning: {
    backgroundColor: '#FFF3E8',
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  warningContent: {
    flex: 1,
    gap: 4,
  },
  warningTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#9A3412',
  },
  warningDescription: {
    fontSize: 12,
    lineHeight: 18,
    color: '#9A3412',
  },
  separator: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 4,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    color: '#64748B',
  },
  passengerName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#17243E',
  },
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  priceValue: {
    fontSize: 14,
    fontWeight: '800',
    color: '#17243E',
  },
  securityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  securityText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#15803D',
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
  electronicTicket: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  ticketBrand: {
    backgroundColor: ORANGE,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  ticketBrandContent: {
    flex: 1,
    gap: 4,
  },
  brandName: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 2,
  },
  brandSubtitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  ticketBody: {
    padding: 16,
    gap: 13,
  },
  confirmationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDF4',
    borderRadius: 10,
    padding: 10,
  },
  confirmationText: {
    flex: 1,
    color: '#166534',
    fontSize: 13,
    fontWeight: '800',
  },
  journeyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  journeyColumn: {
    flex: 1,
    gap: 6,
  },
  cityName: {
    color: '#17243E',
    fontSize: 19,
    fontWeight: '800',
  },
  seatBox: {
    backgroundColor: '#F1F5F9',
    padding: 12,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  seatText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  ticketPrice: {
    fontSize: 20,
    fontWeight: '800',
    color: ORANGE,
  },
  zeroDebit: {
    fontSize: 20,
    fontWeight: '800',
    color: '#15803D',
  },
  qrBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    backgroundColor: '#FFFFFF',
  },
  qrCaption: {
    textAlign: 'center',
    color: '#17243E',
    fontWeight: '700',
    fontSize: 14,
  },
  reference: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 18,
  },
  ticketWarning: {
    backgroundColor: '#FFF3E8',
    padding: 12,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ticketWarningText: {
    flex: 1,
    color: '#9A3412',
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 17,
  },
});
