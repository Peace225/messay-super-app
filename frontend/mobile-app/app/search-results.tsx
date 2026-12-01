// MESSAY_CERTIFIED_DEPARTURES_V1
// Recherche des affectations reelles : jamais d'horaire, tarif ou siege fictif.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import api from '../src/services/api';

type DepartCertifie = {
  affectation_id: string;
  company_id: string;
  gare_id: string;
  destination_id: string;
  date_depart: string;
  heure_depart: string;
  gare_depart: { id: string; nom: string; ville: string };
  destination: { id: string; ville: string };
};
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const pstr = (v: string | string[] | undefined) => typeof v === 'string' ? v.trim() : '';
const validText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
function toIsoDate(input: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(input);
  const iso = m ? `${m[3]}-${m[2]}-${m[1]}` : input;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === iso ? iso : null;
}
function validDepart(v: unknown, companyId: string, dateIso: string): v is DepartCertifie {
  if (!isRecord(v) || !isRecord(v.gare_depart) || !isRecord(v.destination)) return false;
  return validText(v.affectation_id) && UUID.test(v.affectation_id) &&
    v.company_id === companyId && v.date_depart === dateIso &&
    validText(v.gare_id) && UUID.test(v.gare_id) &&
    validText(v.destination_id) && UUID.test(v.destination_id) &&
    validText(v.heure_depart) && /^\d{2}:\d{2}(?::\d{2})?$/.test(v.heure_depart) &&
    validText(v.gare_depart.id) && v.gare_depart.id === v.gare_id &&
    validText(v.gare_depart.nom) && validText(v.gare_depart.ville) &&
    validText(v.destination.id) && v.destination.id === v.destination_id &&
    validText(v.destination.ville);
}
export default function SearchResultsScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const departVille = pstr(params.depart);
  const arriveeVille = pstr(params.destination);
  const companyId = pstr(params.id);
  const companyName = pstr(params.company) || 'Compagnie sélectionnée';
  const dateIso = toIsoDate(pstr(params.date));
  const [rows, setRows] = useState<DepartCertifie[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [gareSelected, setGareSelected] = useState('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setRows([]);
    if (!UUID.test(companyId) || !dateIso || !departVille || !arriveeVille) {
      setError('Recherche incomplète : compagnie, date et villes valides requises.');
      setLoading(false);
      return;
    }
    try {
      const result = await api.get<unknown>('/interurbain/mobile/departs-disponibles', {
        params: { company_id: companyId, date: dateIso },
      });
      if (!isRecord(result.data) || !Array.isArray(result.data.departs)) {
        throw new Error('REPONSE_DEPARTS_INVALIDE');
      }
      // Défense en profondeur : aucune donnée non conforme ne devient réservable.
      const valid = result.data.departs.filter((v): v is DepartCertifie => validDepart(v, companyId, dateIso));
      setRows(valid.filter(v => norm(v.gare_depart.ville) === norm(departVille) &&
        norm(v.destination.ville) === norm(arriveeVille)));
    } catch (e: unknown) {
      const response = isRecord(e) && isRecord(e.response) ? e.response : null;
      const status = response?.status;
      setError(status === 503
        ? 'Les départs certifiés sont momentanément indisponibles. Aucune réservation ne peut être effectuée.'
        : 'Impossible de vérifier les départs auprès du serveur MESSAY. Réessayez.');
    } finally {
      setLoading(false);
    }
  }, [companyId, dateIso, departVille, arriveeVille]);

  useEffect(() => { void load(); }, [load]);
  const gares = useMemo(() => Array.from(new Map(rows.map(v => [v.gare_id, v.gare_depart])).values()), [rows]);
  const visible = useMemo(() => gareSelected === 'all' ? rows : rows.filter(v => v.gare_id === gareSelected), [rows, gareSelected]);

  function choose(it: DepartCertifie) {
    if (!validDepart(it, companyId, dateIso || '')) {
      Alert.alert('Départ invalide', 'Le départ ne peut pas être vérifié.');
      return;
    }
    router.push({ pathname: '/passenger-info', params: {
      affectation_id: it.affectation_id,
      companyId: it.company_id,
      company: companyName,
      depart: it.gare_depart.ville,
      destination: it.destination.ville,
      date: it.date_depart,
      heure: it.heure_depart.slice(0, 5),
      gare: it.gare_depart.nom,
      gareId: it.gare_id,
      destinationId: it.destination_id,
      // Le montant sera calcule par le serveur lors de l'intention GeniusPay.
      // Aucun numero de siege n'est passe a l'ecran suivant.
    } } as any);
  }

  return (
    <SafeAreaView style={s.page}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Retour"><Ionicons name="chevron-back" size={25} color="#FFF" /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={s.headerTitle}>{departVille} → {arriveeVille}</Text>
          <Text style={s.headerSub}>{companyName} · {dateIso ?? 'Date invalide'}</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={s.content}>
        <Text style={s.heading}>Départs certifiés</Text>
        <Text style={s.description}>Seuls les départs programmés et certifiés par la compagnie sont proposés. Le siège sera attribué après confirmation du paiement.</Text>
        {loading && <ActivityIndicator color="#F26A21" size="large" style={{ marginTop: 26 }} />}
        {!loading && error && <View style={s.message}><Text style={s.messageText}>{error}</Text><TouchableOpacity onPress={() => void load()} style={s.retry}><Text style={s.retryText}>Réessayer</Text></TouchableOpacity></View>}
        {!loading && !error && rows.length === 0 && <View style={s.message}><Text style={s.messageText}>Aucun départ certifié trouvé pour cette compagnie, ces villes et cette date. Aucun billet ne peut être réservé.</Text></View>}
        {!loading && !error && rows.length > 0 && <>
          <Text style={s.section}>{visible.length} départ(s) · Gare de départ</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            <TouchableOpacity onPress={() => setGareSelected('all')} style={[s.chip, gareSelected === 'all' && s.selected]}><Text style={[s.chipText, gareSelected === 'all' && s.selectedText]}>Toutes les gares</Text></TouchableOpacity>
            {gares.map(g => <TouchableOpacity key={g.id} onPress={() => setGareSelected(g.id)} style={[s.chip, gareSelected === g.id && s.selected]}><Text style={[s.chipText, gareSelected === g.id && s.selectedText]}>{g.nom}</Text></TouchableOpacity>)}
          </ScrollView>
          {visible.map(it => <View key={it.affectation_id} style={s.card}>
            <View style={s.cardRow}><Ionicons name="bus" color="#F26A21" size={21} /><Text style={s.co}>{companyName}</Text><Text style={s.time}>{it.heure_depart.slice(0, 5)}</Text></View>
            <Text style={s.route}>{it.gare_depart.nom} ({it.gare_depart.ville})</Text>
            <Text style={s.route}>→ {it.destination.ville}</Text>
            <Text style={s.price}>Tarif calculé par MESSAY avant paiement</Text>
            <Text style={s.seat}>Siège attribué par la compagnie après paiement</Text>
            <TouchableOpacity onPress={() => choose(it)} style={s.button}><Text style={s.buttonText}>Réserver ce départ</Text><Ionicons name="arrow-forward" size={16} color="#FFF" /></TouchableOpacity>
          </View>)}
        </>}
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7F8FA' },
  header: { backgroundColor: '#F26A21', paddingHorizontal: 16, paddingVertical: 18, flexDirection: 'row', gap: 12, alignItems: 'center' },
  headerTitle: { color: '#FFF', fontWeight: '900', fontSize: 17 }, headerSub: { color: '#FFF', marginTop: 3, fontSize: 12 },
  content: { padding: 16, paddingBottom: 90 },
  heading: { fontWeight: '900', fontSize: 20, color: '#111827' }, description: { color: '#6B7280', fontSize: 13, marginTop: 6, lineHeight: 19, marginBottom: 14 },
  message: { marginTop: 15, backgroundColor: '#FFF', padding: 18, borderRadius: 14, borderWidth: 1, borderColor: '#E5E7EB' },
  messageText: { fontSize: 13, color: '#374151', lineHeight: 19 }, retry: { marginTop: 15, backgroundColor: '#F26A21', padding: 12, alignItems: 'center', borderRadius: 10 }, retryText: { color: '#FFF', fontWeight: '800' },
  section: { marginTop: 8, fontSize: 13, fontWeight: '800', color: '#374151' }, chips: { gap: 8, paddingVertical: 12 },
  chip: { borderRadius: 10, borderWidth: 1, borderColor: '#FDBA74', backgroundColor: '#FFF', paddingHorizontal: 12, paddingVertical: 8 }, selected: { backgroundColor: '#F26A21' }, chipText: { color: '#9A3412', fontWeight: '700' }, selectedText: { color: '#FFF' },
  card: { backgroundColor: '#FFF', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#F3F4F6', marginBottom: 12 },
  cardRow: { flexDirection: 'row', gap: 9, alignItems: 'center' }, co: { flex: 1, fontWeight: '900', fontSize: 13 }, time: { fontWeight: '900', fontSize: 17, color: '#F26A21' },
  route: { fontSize: 13, fontWeight: '700', color: '#374151', marginTop: 9 }, price: { marginTop: 14, fontSize: 12, color: '#9A3412', fontWeight: '800' },
  seat: { color: '#6B7280', fontSize: 11, marginVertical: 10 }, button: { marginTop: 8, backgroundColor: '#F26A21', paddingVertical: 13, paddingHorizontal: 14, borderRadius: 12, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10 },
  buttonText: { color: '#FFF', fontWeight: '900' },
});
