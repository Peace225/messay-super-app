import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

// STAGING : Supabase SDK reste compatible avec les autres écrans, mais son
// URL est volontairement non résoluble et ses sessions de production ne sont
// jamais lues ni rafraîchies. Les écrans migrés utilisent l'API Neon STAGING.
const isStaging = process.env.EXPO_PUBLIC_MESSAY_TARGET_ENV === 'staging';
// La branche STAGING ne contient aucune URL ou clé Prod dans le code source.
// Pour un futur build PRODUCTION, définir ces deux variables dans EAS Production.
const prodSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const prodSupabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
if (!isStaging && (!prodSupabaseUrl || !prodSupabaseAnonKey)) {
  throw new Error('MESSAY : configuration publique Supabase Production absente.');
}
const supabaseUrl = isStaging ? 'https://messay-staging-supabase-disabled.invalid' : prodSupabaseUrl!;
const supabaseAnonKey = isStaging ? 'STAGING_SUPABASE_INTENTIONNELLEMENT_DESACTIVE' : prodSupabaseAnonKey!;
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: isStaging ? undefined : AsyncStorage,
    autoRefreshToken: !isStaging,
    persistSession: !isStaging,
    detectSessionInUrl: false,
  },
});

// ===== FONCTIONS POUR TON APP =====

// Récupérer les compagnies
export const getCompanies = async () => {
  if (isStaging) {
    const apiUrl = (process.env.EXPO_PUBLIC_API_URL || '').trim().replace(/\/+$/, '');
    if (apiUrl !== 'https://messay-api-staging.onrender.com/api') {
      throw new Error('MESSAY : URL STAGING non conforme.');
    }
    const response = await fetch(`${apiUrl}/interurbain/compagnies`, {
      method: 'GET', credentials: 'omit', headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error('Compagnies STAGING indisponibles.');
    const payload = (await response.json()) as { environnement: string; compagnies: unknown[] };
    if (payload.environnement !== 'staging' || !Array.isArray(payload.compagnies)) {
      throw new Error('Répertoire STAGING invalide.');
    }
    return payload.compagnies;
  }
  const { data, error } = await supabase
   .from('companies')
   .select('*')
   .order('name');

  if (error) throw error;
  return data;
};

// Récupérer les trajets
export const getTrajets = async (depart: string, arrivee: string) => {
  if (isStaging) throw new Error('MESSAY : utilisez le catalogue Neon STAGING pour les trajets.');
  const { data, error } = await supabase
   .from('Trajet')
   .select('*')
   .ilike('depart', `%${depart}%`)
   .ilike('arrivee', `%${arrivee}%`)
   .order('heure_depart');

  if (error) throw error;
  return data;
};

// Créer un ticket
export const createTicket = async (ticketData: any) => {
  if (isStaging) throw new Error('MESSAY STAGING : billets réels désactivés.');
  const { data, error } = await supabase
   .from('Ticket')
   .insert([ticketData])
   .select()
   .single();

  if (error) throw error;
  return data;
};

// Récupérer les tickets d'un user
export const getUserTickets = async (userId: string) => {
  if (isStaging) throw new Error('MESSAY STAGING : tickets utilisateurs non disponibles.');
  const { data, error } = await supabase
   .from('Ticket')
   .select('*, Trajet(*)')
   .eq('user_id', userId)
   .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
};