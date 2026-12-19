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
          Mes tickets
        </Text>

        <Text style={styles.demoLabel}>DEMO</Text>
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
          <Text style={styles.warningText}>
            BILLETS TEST - NON VALABLES POUR VOYAGER
          </Text>
        </View>

        <Text style={styles.title}>
          Mes billets interurbains
        </Text>

        <Text style={styles.description}>
          {visibleTickets.length} billet(s) de demonstration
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
                Reessayer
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
              Aucun billet DEMO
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
            <Text style={styles.ticketTitle}>
              Billet interurbain TEST
            </Text>

            <Text style={styles.description}>
              Passager : {ticket.passager_nom}
            </Text>

            <Text style={styles.description}>
              Emis le : {
                Number.isFinite(Date.parse(ticket.cree_le))
                  ? new Date(ticket.cree_le)
                      .toLocaleDateString('fr-FR')
                  : 'Date non renseignee'
              }
            </Text>

            <Text style={styles.price}>
              {ticket.montant_indicatif_xof.toLocaleString('fr-FR')}
              {' FCFA'}
            </Text>

            <Text style={styles.description}>
              Tarif indicatif - montant debite : 0 FCFA
            </Text>

            <Text style={styles.seat}>
              Siege en attente d'attribution
            </Text>

            <Text style={styles.reference}>
              Reference : {ticket.id}
            </Text>

            <Pressable
              style={styles.button}
              onPress={() => setSelected(
                selected === ticket.id ? null : ticket.id
              )}
            >
              <Text style={styles.buttonText}>
                {selected === ticket.id
                  ? 'Masquer le QR Code'
                  : 'Afficher mon QR Code'}
              </Text>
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
                  QR CODE TEST
                </Text>

                <Text style={styles.description}>
                  Non valable pour embarquement.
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
    padding: 20,
    gap: 16,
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
    padding: 14,
    borderRadius: 12,
    backgroundColor: '#FFF3E8',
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
    fontSize: 18,
    fontWeight: '800',
    color: '#17243E',
  },
  price: {
    color: ORANGE,
    fontSize: 26,
    fontWeight: '800',
  },
  seat: {
    fontWeight: '700',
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
