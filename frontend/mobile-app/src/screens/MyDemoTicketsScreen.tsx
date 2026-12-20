import React, {
  useCallback,
  useRef,
  useState,
} from 'react';

import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';

import { useAuthStore } from '../store/authStore';

import {
  interurbainDemoApi,
  type DemoHistoryTicket,
} from '../services/interurbainDemoApi';

const ORANGE = '#E95320';

export default function MyDemoTicketsScreen() {
  const epoch = useAuthStore(s => s.sessionEpoch);
  const owner = useAuthStore(s => s.user?.id ?? null);
  const allowed = useAuthStore(s => s.isAuthenticated && !!s.accessToken && s.user?.role === 'USER');
  if (!allowed || !owner) return null;
  return <DemoTicketsSession key={`${owner}:${epoch}`} epoch={epoch} owner={owner} />;
}

function DemoTicketsSession({ epoch, owner }: { epoch: number; owner: string }) {
  const current = () => {
    const s = useAuthStore.getState();
    return s.sessionEpoch === epoch && s.user?.id === owner && s.user.role === 'USER' && s.isAuthenticated && !!s.accessToken;
  };
  const router = useRouter();

  const userId = useAuthStore(
    state => state.user?.id ?? null
  );

  const [tickets, setTickets] =
    useState<DemoHistoryTicket[]>([]);

  const [ownerId, setOwnerId] =
    useState<string | null>(null);

  const [selected, setSelected] =
    useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const requestRef = useRef(0);

  const load = useCallback(async () => {
    if (!current()) return;
    const request = ++requestRef.current;
    const actor = useAuthStore.getState().user?.id;

    setLoading(true);
    setTickets([]);
    setSelected(null);
    setOwnerId(null);
    setError(null);

    try {
      if (!actor) {
        throw new Error('Connexion requise.');
      }

      const rows = await interurbainDemoApi.getTickets();

      if (
        request !== requestRef.current ||
        useAuthStore.getState().user?.id !== actor
      ) {
        return;
      }

      setOwnerId(actor);
      setTickets(rows);
    } catch {
      if (!current() || request !== requestRef.current) return;

      setTickets([]);
      setOwnerId(null);

      setError(
        'Impossible de recuperer vos billets DEMO. Verifiez votre connexion.'
      );
    } finally {
      if (current() && request === requestRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load();

    return () => {
      requestRef.current += 1;
    };
  }, [load, userId]));

  const visibleTickets =
    userId && ownerId === userId ? tickets : [];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Ionicons
            name="arrow-back"
            size={25}
            color="#FFFFFF"
          />
        </Pressable>

        <Text style={styles.headerTitle}>
          Mes billets
        </Text>

        <Text style={styles.demoLabel}>Mode test</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void load()}
            tintColor={ORANGE}
          />
        }
      >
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
              Billets non valables pour voyager.
              Aucun paiement réel.
            </Text>
          </View>
        </View>

        <Text style={styles.title}>
          Mes voyages
        </Text>

        <Text style={styles.description}>
          {visibleTickets.length}{' '}
          {visibleTickets.length === 1
            ? 'billet électronique'
            : 'billets électroniques'}
        </Text>

        {loading && (
          <ActivityIndicator size="large" color={ORANGE} />
        )}

        {!loading && error && (
          <View style={styles.card}>
            <Text style={styles.description}>{error}</Text>

            <Pressable
              style={styles.button}
              onPress={() => void load()}
            >
              <Text style={styles.buttonText}>
                Réessayer
              </Text>
            </Pressable>
          </View>
        )}

        {!loading && !error && visibleTickets.length === 0 && (
          <View style={styles.card}>
            <Ionicons
              name="ticket-outline"
              size={48}
              color={ORANGE}
            />

            <Text style={styles.ticketTitle}>
              Aucun billet disponible
            </Text>

            <Pressable
              style={styles.button}
              onPress={() => router.push('/buy-ticket')}
            >
              <Text style={styles.buttonText}>
                Rechercher un trajet
              </Text>
            </Pressable>
          </View>
        )}

        {visibleTickets.map(ticket => (
          <View key={ticket.id} style={styles.card}>
            <View style={styles.ticketHeader}>
              <View style={styles.busIcon}>
                <Ionicons
                  name="bus-outline"
                  size={28}
                  color={ORANGE}
                />
              </View>

              <View style={styles.ticketHeading}>
                <Text style={styles.ticketTitle}>
                  Billet interurbain
                </Text>

                <Text style={styles.dateText}>
                  Émis le : {
                    Number.isFinite(Date.parse(ticket.cree_le))
                      ? new Date(ticket.cree_le)
                          .toLocaleDateString('fr-FR')
                      : 'Date non renseignée'
                  }
                </Text>
              </View>

              <View style={styles.statusBadge}>
                <Text style={styles.statusText}>
                  Confirmé
                </Text>
              </View>
            </View>

            <View style={styles.separator} />

            <Text style={styles.label}>PASSAGER</Text>

            <Text style={styles.passengerName}>
              {ticket.passager_nom}
            </Text>

            <View style={styles.priceRow}>
              <View style={styles.priceColumn}>
                <Text style={styles.description}>
                  Tarif indicatif
                </Text>

                <Text style={styles.price}>
                  {ticket.montant_indicatif_xof.toLocaleString('fr-FR')}
                  {' FCFA'}
                </Text>
              </View>

              <View style={styles.debitColumn}>
                <Text style={styles.description}>
                  Débit réel
                </Text>

                <Text style={styles.zeroDebit}>
                  0 FCFA
                </Text>
              </View>
            </View>

            <View style={styles.seatBox}>
              <Ionicons
                name="time-outline"
                size={19}
                color="#64748B"
              />
              <Text style={styles.seat}>
                Siège en attente d’attribution
              </Text>
            </View>

            <View style={styles.separator} />

            <Pressable
              style={styles.button}
              onPress={() => setSelected(
                selected === ticket.id ? null : ticket.id
              )}
            >
              <View style={styles.buttonRow}>
                <Ionicons
                  name="qr-code-outline"
                  size={21}
                  color="#FFFFFF"
                />

                <Text style={styles.buttonText}>
                  {selected === ticket.id
                    ? 'Masquer mon billet'
                    : 'Voir mon billet'}
                </Text>
              </View>
            </Pressable>

            {selected === ticket.id && (
              <View style={styles.qrBox}>
                <QRCode
                  value={ticket.qr_payload}
                  size={210}
                  ecl="H"
                  backgroundColor="#FFFFFF"
                  color="#101828"
                />

                <Text style={styles.warningText}>
                  BILLET DE TEST
                </Text>

                <Text style={styles.description}>
                  Non valable pour voyager.
                </Text>

                <Text selectable style={styles.reference}>
                  Référence : {ticket.id}
                </Text>
              </View>
            )}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    backgroundColor: ORANGE,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  headerTitle: {
    flex: 1,
    fontSize: 23,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  demoLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  content: {
    padding: 16,
    paddingBottom: 32,
    gap: 16,
    backgroundColor: '#F8FAFC',
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: '#17243E',
  },
  description: {
    fontSize: 14,
    color: '#64748B',
    lineHeight: 21,
  },
  warning: {
    padding: 15,
    borderRadius: 14,
    backgroundColor: '#FFF3E8',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  warningContent: {
    flex: 1,
    gap: 4,
  },
  warningTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#9A3412',
  },
  warningDescription: {
    fontSize: 12,
    lineHeight: 18,
    color: '#9A3412',
  },
  ticketHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  busIcon: {
    backgroundColor: '#FFF3E8',
    padding: 12,
    borderRadius: 14,
  },
  ticketHeading: {
    flex: 1,
    gap: 4,
  },
  dateText: {
    fontSize: 11,
    color: '#64748B',
  },
  statusBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#166534',
  },
  separator: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 3,
  },
  label: {
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '700',
    color: '#64748B',
  },
  passengerName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#17243E',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  priceColumn: {
    flex: 1,
    gap: 4,
  },
  debitColumn: {
    gap: 4,
    alignItems: 'flex-end',
  },
  zeroDebit: {
    fontSize: 17,
    fontWeight: '800',
    color: '#15803D',
  },
  seatBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  warningText: {
    color: '#9A3412',
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  card: {
    padding: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    gap: 12,
  },
  ticketTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#17243E',
  },
  price: {
    color: ORANGE,
    fontSize: 26,
    fontWeight: '800',
  },
  seat: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#17243E',
  },
  reference: {
    fontSize: 11,
    color: '#64748B',
  },
  button: {
    backgroundColor: ORANGE,
    padding: 15,
    borderRadius: 12,
    alignItems: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  qrBox: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 18,
    gap: 12,
  },
});
