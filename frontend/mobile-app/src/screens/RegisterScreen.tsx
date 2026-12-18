import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, Easing, KeyboardAvoidingView, Platform, ScrollView,
  StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View, Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import axios from 'axios';
import { passengerAuthService } from '../services/passengerAuthService';
import { useAuthStore } from '../store/authStore';
import {
  LEGAL_LINKS,
  LEGAL_TERMS_VERSION,
} from '../services/legalLinks';

async function openLegalDocument(url: string): Promise<void> {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(
      'Document indisponible',
      'Impossible d’ouvrir ce document. Veuillez réessayer.'
    );
  }
}

type Step = 0 | 1 | 2;
const STAGING = process.env.EXPO_PUBLIC_MESSAY_TARGET_ENV?.trim() === 'staging';
const validInvitation = (value: string) => /^MSY-STG-[A-Za-z0-9_-]{43}$/.test(value.trim());
const ORANGE = '#FF7900';
const PHONE_REGEX = /^(?:0[157]\d{8})$/;

function normalizeIvoryCoastPhone(value: string): string | null {
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('225') && digits.length === 13) digits = digits.slice(3);
  return PHONE_REGEX.test(digits) ? `+225${digits}` : null;
}

function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const remote = error.response?.data as { message?: unknown; error?: unknown } | undefined;
    const message = remote?.message ?? remote?.error;
    if (status === 404 || status === 501) return 'La vérification SMS n’est pas encore activée sur le serveur MESSAY.';
    if (status === 429) return 'Trop de tentatives. Réessayez après le délai indiqué.';
    if (status === 400 || status === 401 || status === 422) return typeof message === 'string' ? message : 'Code invalide ou expiré.';
    if (!error.response) return 'Connexion au serveur impossible. Vérifiez Internet et réessayez.';
    return typeof message === 'string' ? message : 'Le serveur MESSAY ne peut pas traiter cette demande.';
  }
  return error instanceof Error ? error.message : 'Une erreur est survenue.';
}

export default function RegisterScreen() {
  const router = useRouter();
  const setSession = useAuthStore(state => state.setSession);
  const [step, setStep] = useState<Step>(0);
  const [nom, setNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [invitationCode, setInvitationCode] = useState('');
  const canRegister = acceptedTerms && (!STAGING || validInvitation(invitationCode));
  const [loading, setLoading] = useState(false);
  const inFlight = useRef(false);
  const slide = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const logoScale = useRef(new Animated.Value(1)).current;
  const glowFloat = useRef(new Animated.Value(0)).current;
  const progressAnimation = useRef(new Animated.Value(0)).current;
  const [transitioning, setTransitioning] = useState(false);
  const changingStep = useRef(false);

  useEffect(() => {
    const logoLoop = Animated.loop(Animated.sequence([
      Animated.timing(logoScale, { toValue: 1.07, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(logoScale, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    const ambientLoop = Animated.loop(Animated.sequence([
      Animated.timing(glowFloat, { toValue: 1, duration: 3500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(glowFloat, { toValue: 0, duration: 3500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    logoLoop.start();
    ambientLoop.start();
    return () => { logoLoop.stop(); ambientLoop.stop(); };
  }, [logoScale, glowFloat]);

  const goToStep = useCallback((target: Step) => {
    if (changingStep.current || target === step) return;
    changingStep.current = true;
    setTransitioning(true);
    Animated.parallel([
      Animated.timing(opacity, { toValue: 0, duration: 150, useNativeDriver: true }),
      Animated.timing(slide, { toValue: target > step ? -28 : 28, duration: 150, useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (!finished) { changingStep.current = false; setTransitioning(false); return; }
      slide.setValue(target > step ? 34 : -34);
      setStep(target);
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 350, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.spring(slide, { toValue: 0, speed: 16, bounciness: 5, useNativeDriver: true }),
        Animated.timing(progressAnimation, { toValue: target, duration: 420, useNativeDriver: false }),
      ]).start(() => { changingStep.current = false; setTransitioning(false); });
    });
  }, [opacity, progressAnimation, slide, step]);

  const registerPassenger = async () => {
    if (inFlight.current || transitioning) return;

    const formatted = normalizeIvoryCoastPhone(telephone);

    if (!formatted) {
      Alert.alert('Numéro invalide', 'Saisissez un numéro mobile ivoirien valide.');
      return;
    }

    if (nom.trim().length < 2) {
      Alert.alert('Nom requis', 'Saisissez votre nom complet.');
      return;
    }

    if (password.length < 8 || password.length > 128) {
      Alert.alert('Mot de passe invalide', 'Utilisez entre 8 et 128 caractères.');
      return;
    }

    if (password !== confirmPassword) {
      Alert.alert('Confirmation incorrecte', 'Les mots de passe sont différents.');
      return;
    }

    if (!acceptedTerms) {
      Alert.alert(
        'Conditions générales',
        'Veuillez accepter les conditions générales d’utilisation de MESSAY.'
      );
      return;
    }

    if (STAGING && !validInvitation(invitationCode)) {
      Alert.alert('Invitation requise', 'Saisissez le code individuel fourni par MESSAY.');
      return;
    }

    inFlight.current = true;
    setLoading(true);
    let accountCreated = false;

    try {
      await passengerAuthService.register({
        nom: nom.trim(),
        telephone: formatted,
        password,
        acceptedTerms,
        termsVersion: LEGAL_TERMS_VERSION,
        ...(STAGING ? { invitationCode: invitationCode.trim() } : {}),
      });

      accountCreated = true;
      setInvitationCode('');

      // Le backend authentifie le compte réellement créé.
      const session = await passengerAuthService.login(
        formatted,
        password
      );

      if (session.user.isVerified !== false) {
        throw new Error('Statut du nouveau compte inattendu.');
      }

      await setSession(session);

      setPassword('');
      setConfirmPassword('');
      router.replace('/(tabs)/home');
    } catch (error) {
      if (accountCreated) {
        Alert.alert(
          'Compte créé',
          'Votre compte est enregistré, mais la connexion automatique a échoué. Connectez-vous avec votre numéro et votre mot de passe.',
          [
            {
              text: 'Se connecter',
              onPress: () => router.replace('/(auth)/login'),
            },
          ]
        );
      } else {
        const status = axios.isAxiosError(error)
          ? error.response?.status
          : undefined;

        if (status === 409) {
          Alert.alert(
            'Numéro déjà enregistré',
            'Ce numéro possède déjà un compte. Utilisez la connexion.',
            [
              {
                text: 'Se connecter',
                onPress: () => router.replace('/(auth)/login'),
              },
              { text: 'Fermer' },
            ]
          );
        } else {
          Alert.alert('Inscription impossible', errorMessage(error));
        }
      }
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  };

  const next = () => {
    if (transitioning || loading) return;

    if (step === 0) {
      if (nom.trim().length < 2) {
        Alert.alert('Nom requis', 'Entrez votre nom complet.');
        return;
      }
      goToStep(1);
    } else if (step === 1) {
      if (!normalizeIvoryCoastPhone(telephone)) {
        Alert.alert('Numéro invalide', 'Saisissez un numéro ivoirien valide.');
        return;
      }
      goToStep(2);
    } else {
      void registerPassenger();
    }
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <LinearGradient colors={['#0A1223', '#111D34', '#0A1223']} style={StyleSheet.absoluteFill} />
      <Animated.View pointerEvents="none" style={[styles.orbTop, {
        transform: [{ translateY: glowFloat.interpolate({ inputRange: [0, 1], outputRange: [0, 40] }) }],
        opacity: glowFloat.interpolate({ inputRange: [0, 1], outputRange: [0.16, 0.30] }),
      }]} />
      <Animated.View pointerEvents="none" style={[styles.orbBottom, {
        transform: [{ translateY: glowFloat.interpolate({ inputRange: [0, 1], outputRange: [20, -20] }) }],
      }]} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Animated.View style={[styles.brandIcon, { transform: [{ scale: logoScale }] }]}><Ionicons name="flash" size={30} color="white" /></Animated.View>
          <Text style={styles.brand}>MESSAY</Text>
          <Text style={styles.slogan}>Votre mobilité commence ici</Text>
          <View style={styles.progress}>
            {[0, 1, 2].map(i => (
              <View key={i} style={styles.progressPart}>
                <Animated.View style={[styles.progressFill, {
                  width: progressAnimation.interpolate({
                    inputRange: [i - 1, i], outputRange: ['0%', '100%'], extrapolate: 'clamp',
                  }),
                }]} />
              </View>
            ))}
          </View>
          <Animated.View style={{ opacity, transform: [{ translateX: slide }] }}>
          <Text style={styles.stepLabel}>ÉTAPE {step + 1} SUR 3</Text>
          <Text style={styles.heading}>{step === 0 ? 'Comment vous appelez-vous ?' : step === 1 ? 'Votre numéro de téléphone' : 'Sécurisez votre compte'}</Text>
          <Text style={styles.description}>{step === 0 ? 'Votre nom sera utilisé pour vos réservations.' : step === 1 ? 'Votre numéro sera enregistré sur votre compte.' : 'Choisissez un mot de passe pour accéder à MESSAY.'}</Text>
          <View style={styles.card}>
            {step === 0 && <View><Text style={styles.label}>Nom complet</Text><TextInput style={styles.input} placeholder="Ex. Aminata Koné" placeholderTextColor="#7D8DA9" value={nom} onChangeText={setNom} autoCapitalize="words" maxLength={100} autoCorrect={false} editable={!loading} autoFocus /></View>}
            {step === 1 && <View><Text style={styles.label}>Téléphone mobile</Text><View style={styles.phoneRow}><Text style={styles.prefix}>+225</Text><TextInput style={[styles.input, styles.phoneInput]} placeholder="07 00 00 00 00" placeholderTextColor="#7D8DA9" keyboardType="phone-pad" value={telephone} onChangeText={setTelephone} maxLength={20} editable={!loading} autoComplete="tel" /></View></View>}
            {step === 2 && (
              <View>
                <Text style={styles.label}>Mot de passe</Text>
                <TextInput
                  style={styles.input}
                  placeholder="8 caractères minimum"
                  placeholderTextColor="#7D8DA9"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete="new-password"
                  autoCapitalize="none"
                  maxLength={128}
                  editable={!loading}
                />
                <Text style={[styles.label, { marginTop: 18 }]}>
                  Confirmer le mot de passe
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="Confirmez votre mot de passe"
                  placeholderTextColor="#7D8DA9"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry
                  autoComplete="new-password"
                  autoCapitalize="none"
                  maxLength={128}
                  editable={!loading}
                />

                {STAGING && <View style={styles.legalSection}>
                  <Text style={styles.label}>Code d’invitation — test MESSAY</Text>
                  <TextInput style={styles.input} value={invitationCode}
                    onChangeText={setInvitationCode} autoCapitalize="none"
                    autoCorrect={false} secureTextEntry editable={!loading}
                    placeholder="MSY-STG-…" placeholderTextColor="#7D8DA9"
                    accessibilityLabel="Code d’invitation" maxLength={80} />
                  <Text style={styles.legalNotice}>Code individuel à usage unique. Aucun paiement réel.</Text>
                </View>}
                <View style={styles.legalSection}>
                  <TouchableOpacity
                    style={styles.legalConsentRow}
                    disabled={loading}
                    accessibilityRole="checkbox"
                    accessibilityState={{
                      checked: acceptedTerms,
                      disabled: loading,
                    }}
                    onPress={() => setAcceptedTerms(value => !value)}
                  >
                    <Ionicons
                      name={acceptedTerms ? 'checkbox' : 'square-outline'}
                      size={24}
                      color={acceptedTerms ? ORANGE : '#94A3B8'}
                    />
                    <Text style={styles.legalConsentText}>
                      J’accepte les conditions générales
                      d’utilisation de MESSAY.
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    accessibilityRole="link"
                    onPress={() => void openLegalDocument(LEGAL_LINKS.terms)}
                  >
                    <Text style={styles.legalLink}>
                      Conditions générales d’utilisation
                    </Text>
                  </TouchableOpacity>

                  <Text style={styles.legalNotice}>
                    Découvrez comment MESSAY traite et protège
                    vos données personnelles.
                  </Text>

                  <TouchableOpacity
                    accessibilityRole="link"
                    onPress={() => void openLegalDocument(LEGAL_LINKS.privacy)}
                  >
                    <Text style={styles.legalLink}>
                      Politique de confidentialité
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
            <TouchableOpacity
              disabled={loading || transitioning || (step === 2 && !canRegister)}
              onPress={next}
              accessibilityRole="button"
              accessibilityState={{
                disabled: loading || transitioning || (step === 2 && !canRegister),
              }}
              style={[
                styles.action,
                step === 2 && !canRegister && styles.actionDisabled,
              ]}
            >
              <LinearGradient colors={['#FF8C00', '#F97316']} style={styles.actionGradient}>
                {loading ? <ActivityIndicator color="white" /> : <><Text style={styles.actionText}>{step === 0 ? 'SUIVANT' : step === 1 ? 'SUIVANT' : 'CRÉER MON COMPTE'}</Text><Ionicons name="arrow-forward" size={20} color="white" /></>}
              </LinearGradient>
            </TouchableOpacity>
            <View style={styles.bottomNav}>
              {step > 0 && <TouchableOpacity disabled={loading || transitioning} onPress={() => goToStep(step === 2 ? 1 : 0)}><Text style={styles.link}>← Retour</Text></TouchableOpacity>}
              <TouchableOpacity disabled={loading || transitioning} onPress={() => router.replace('/(auth)/login')}><Text style={styles.secondary}>Déjà inscrit ? <Text style={styles.link}>Connexion</Text></Text></TouchableOpacity>
            </View>
          </View>
          </Animated.View>
          <Text style={styles.foot}>Inscription passager • Numéro non vérifié par SMS</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  legalSection: {
    marginTop: 22,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: '#334155',
    gap: 12,
  },
  legalConsentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
  },
  legalConsentText: {
    flex: 1,
    color: '#CBD5E1',
    fontSize: 13,
    lineHeight: 20,
  },
  legalLink: {
    color: '#FDBA74',
    fontSize: 13,
    fontWeight: '700',
    textDecorationLine: 'underline',
    lineHeight: 22,
  },
  legalNotice: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 19,
  },
  actionDisabled: {
    opacity: 0.45,
  },
  root: { flex: 1, backgroundColor: '#0A1223' }, flex: { flex: 1 },
  orbTop: { position: 'absolute', width: 290, height: 290, borderRadius: 145, backgroundColor: '#F97316', top: -150, right: -120 },
  orbBottom: { position: 'absolute', width: 260, height: 260, borderRadius: 130, backgroundColor: '#334EA7', opacity: 0.16, bottom: -150, left: -100 },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 48 },
  brandIcon: { backgroundColor: '#F97316', width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 16 },
  brand: { textAlign: 'center', color: '#FFFFFF', fontWeight: '900', fontSize: 32, letterSpacing: 3 },
  slogan: { textAlign: 'center', color: '#CBD5E1', marginTop: 6, marginBottom: 30 },
  progress: { flexDirection: 'row', gap: 8, marginBottom: 15 },
  progressPart: { flex: 1, height: 5, borderRadius: 8, backgroundColor: '#334155', overflow: 'hidden' },
  progressFill: { backgroundColor: '#F97316', height: '100%', borderRadius: 8 },
  progressActive: { backgroundColor: '#F97316' }, stepLabel: { color: '#FDBA74', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  heading: { color: 'white', fontSize: 24, fontWeight: '800', marginTop: 9, marginBottom: 7 },
  description: { color: '#94A3B8', fontSize: 14, lineHeight: 21, marginBottom: 22 },
  card: { borderRadius: 24, backgroundColor: '#14223A', borderWidth: 1, borderColor: '#283A57', padding: 22 },
  label: { fontSize: 12, fontWeight: '700', color: '#CBD5E1', marginBottom: 9 },
  input: { height: 58, borderRadius: 13, borderWidth: 1, borderColor: '#44536B', backgroundColor: '#0A1629', paddingHorizontal: 15, color: 'white', fontSize: 16 },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  prefix: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' }, phoneInput: { flex: 1 },
  otpInput: { letterSpacing: 9, fontWeight: '800', textAlign: 'center', fontSize: 24 },
  resend: { alignItems: 'center', paddingVertical: 16 }, link: { color: '#FDBA74', fontSize: 13, fontWeight: '800' },
  action: { borderRadius: 14, overflow: 'hidden', marginTop: 22 },
  actionGradient: { height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  actionText: { color: 'white', fontWeight: '900', fontSize: 14 },
  bottomNav: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20, gap: 10 },
  secondary: { color: '#CBD5E1', fontSize: 12 }, foot: { color: '#64748B', textAlign: 'center', marginTop: 25, fontSize: 12 },
});
