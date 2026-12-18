
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Dimensions,
  StatusBar,
  ScrollView,
  Animated,
  Easing,
  AccessibilityInfo,
} from 'react-native';

import axios from 'axios';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { useAuthStore } from '../store/authStore';
import { authService } from '../services/authService';

// ============================================================
// MESSAY MOBILE - ÉCRAN DE CONNEXION
// ============================================================

const { width } = Dimensions.get('window');

type ApiErrorResponse = {
  error?: string;
  message?: string;
};

// ============================================================
// NORMALISATION DU TÉLÉPHONE
// ============================================================

function normalizeTelephone(value: string): string | null {
  let digits = value.replace(/\D/g, '');

  // Exemple : 2250700000000 -> 0700000000
  if (digits.startsWith('225') && digits.length === 13) {
    digits = digits.slice(3);
  }

  // Numéro ivoirien : 10 chiffres
  if (!/^\d{10}$/.test(digits)) {
    return null;
  }

  return `+225${digits}`;
}

// ============================================================
// ÉCRAN PRINCIPAL
// ============================================================

export default function LoginScreen() {
  const router = useRouter();

  // ----------------------------------------------------------
  // ÉTATS LOCAUX
  // ----------------------------------------------------------

  const [telephone, setTelephone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Empêche les doubles soumissions immédiates
  const submittingRef = useRef(false);

  // ----------------------------------------------------------
  // STORE D'AUTHENTIFICATION
  // ----------------------------------------------------------

  const {
    user,
    isAuthenticated,
    isLoading: authLoading,
  } = useAuthStore();

  const isBusy = loading || authLoading;

  // Animations strictement visuelles : aucun impact sur authService ou les routes.
  const entrance = useRef(new Animated.Value(0)).current;
  const cardEntrance = useRef(new Animated.Value(0)).current;
  const haloMotion = useRef(new Animated.Value(0)).current;
  const buttonScale = useRef(new Animated.Value(1)).current;
  const [focusedField, setFocusedField] = useState<'phone' | 'password' | null>(null);

  useEffect(() => {
    let mounted = true;
    let haloLoop: Animated.CompositeAnimation | undefined;
    const intro: Animated.CompositeAnimation[] = [];

    AccessibilityInfo.isReduceMotionEnabled().then((reduceMotion) => {
      if (!mounted) return;
      if (reduceMotion) {
        entrance.setValue(1);
        cardEntrance.setValue(1);
        return;
      }
      const first = Animated.timing(entrance, {
        toValue: 1, duration: 720,
        easing: Easing.out(Easing.cubic), useNativeDriver: true,
      });
      const second = Animated.timing(cardEntrance, {
        toValue: 1, duration: 800, delay: 170,
        easing: Easing.out(Easing.cubic), useNativeDriver: true,
      });
      intro.push(first, second);
      first.start();
      second.start();
      haloLoop = Animated.loop(Animated.sequence([
        Animated.timing(haloMotion, {
          toValue: 1, duration: 4200,
          easing: Easing.inOut(Easing.sin), useNativeDriver: true,
        }),
        Animated.timing(haloMotion, {
          toValue: 0, duration: 4200,
          easing: Easing.inOut(Easing.sin), useNativeDriver: true,
        }),
      ]));
      haloLoop.start();
    }).catch(() => {
      if (mounted) { entrance.setValue(1); cardEntrance.setValue(1); }
    });

    return () => {
      mounted = false;
      intro.forEach((animation) => animation.stop());
      haloLoop?.stop();
    };
  }, [entrance, cardEntrance, haloMotion]);

  const animateButton = (pressed: boolean) => {
    Animated.spring(buttonScale, {
      toValue: pressed ? 0.975 : 1,
      friction: 6, tension: 130, useNativeDriver: true,
    }).start();
  };

  // ==========================================================
  // REDIRECTION SELON LE RÔLE
  // ==========================================================

  const handleRedirect = useCallback(
    (role: string): void => {
      switch (role) {
        case 'CHAUFFEUR':
          router.replace('/chauffeur-dashboard');
          break;

        case 'CONDUCTEUR':
          router.replace('/conducteur-dashboard');
          break;

        case 'USER':
        case 'ADMIN':
        case 'PARTENAIRE':
        case 'VENDEUR':
        default:
          router.replace('/(tabs)/home');
          break;
      }
    },
    [router]
  );

  // ==========================================================
  // REDIRECTION AUTOMATIQUE APRÈS CONNEXION
  // ==========================================================

  useEffect(() => {
    if (
      authLoading ||
      !isAuthenticated ||
      !user
    ) {
      return;
    }

    const timer = setTimeout(() => {
      handleRedirect(user.role);
    }, 100);

    return () => {
      clearTimeout(timer);
    };
  }, [
    authLoading,
    isAuthenticated,
    user,
    handleRedirect,
  ]);

  // ==========================================================
  // CONNEXION AU BACKEND MESSAY
  // ==========================================================

  const handleLogin = async (): Promise<void> => {
    // Empêcher plusieurs requêtes simultanées
    if (
      submittingRef.current ||
      loading ||
      authLoading
    ) {
      return;
    }

    // --------------------------------------------------------
    // Validation du formulaire
    // --------------------------------------------------------

    if (!telephone.trim() || !password.trim()) {
      Alert.alert(
        'Champs requis',
        'Veuillez entrer votre numéro de téléphone et votre mot de passe.'
      );
      return;
    }

    // --------------------------------------------------------
    // Normalisation du téléphone
    // --------------------------------------------------------

    const formattedTelephone =
      normalizeTelephone(telephone);

    if (!formattedTelephone) {
      Alert.alert(
        'Numéro invalide',
        'Veuillez saisir un numéro ivoirien valide de 10 chiffres.'
      );
      return;
    }

    submittingRef.current = true;
    setLoading(true);

    try {
      // ------------------------------------------------------
      // Connexion via authService
      //
      // authService.login() doit déjà :
      // 1. Envoyer les identifiants au backend
      // 2. Vérifier les tokens JWT
      // 3. Enregistrer les tokens dans Zustand
      // 4. Enregistrer le profil utilisateur
      // ------------------------------------------------------

      await authService.login({
        telephone: formattedTelephone,
        password,
      });

      // IMPORTANT :
      // Ne pas rappeler setTokens() ou setUser() ici.
      //
      // Le useEffect effectue automatiquement
      // la redirection après la mise à jour
      // du store Zustand.

      if (__DEV__) {
        console.log(
          '[MESSAY LOGIN] Authentification terminée'
        );
      }

    } catch (error: unknown) {
      // ------------------------------------------------------
      // Erreurs API
      // ------------------------------------------------------

      if (axios.isAxiosError<ApiErrorResponse>(error)) {
        const status = error.response?.status;

        const serverMessage =
          error.response?.data?.message ||
          error.response?.data?.error;

        // Aucun retour du serveur
        if (!error.response) {
          const isTimeout =
            error.code === 'ECONNABORTED' ||
            error.code === 'ETIMEDOUT';

          Alert.alert(
            isTimeout
              ? 'Délai dépassé'
              : 'Erreur réseau',
            isTimeout
              ? 'Le serveur MESSAY met trop de temps à répondre. Veuillez réessayer.'
              : 'Impossible de contacter le serveur MESSAY. Vérifiez votre connexion Internet.'
          );

          return;
        }

        // Identifiants refusés
        if (status === 400 || status === 401) {
          Alert.alert(
            'Échec de connexion',
            serverMessage ||
              'Numéro de téléphone ou mot de passe incorrect.'
          );

          return;
        }

        // Compte bloqué ou accès refusé
        if (status === 403) {
          Alert.alert(
            'Accès refusé',
            serverMessage ||
              "Votre compte n'est pas autorisé à accéder à MESSAY."
          );

          return;
        }

        // Trop de tentatives
        if (status === 429) {
          Alert.alert(
            'Trop de tentatives',
            'Veuillez patienter avant de réessayer.'
          );

          return;
        }

        // Problème backend
        if (status && status >= 500) {
          Alert.alert(
            'Serveur indisponible',
            'Le serveur MESSAY rencontre temporairement une difficulté. Veuillez réessayer.'
          );

          return;
        }

        Alert.alert(
          'Erreur de connexion',
          serverMessage ||
            'Impossible de vous connecter.'
        );

        return;
      }

      // ------------------------------------------------------
      // Erreurs de validation ou de session
      // ------------------------------------------------------

      if (__DEV__) {
        console.error('[MESSAY LOGIN]', error);
      }

      Alert.alert(
        'Erreur de connexion',
        error instanceof Error
          ? error.message
          : 'Une erreur inattendue est survenue.'
      );

    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  // ==========================================================
  // INTERFACE MOTION DESIGN PREMIUM
  // ==========================================================

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      <LinearGradient
        colors={['#081021', '#11182D', '#080C19']}
        locations={[0, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />

      <Animated.View
        pointerEvents="none"
        style={[styles.ambientGlow, styles.ambientTop, {
          opacity: haloMotion.interpolate({ inputRange: [0, 1], outputRange: [0.65, 1] }),
          transform: [{ scale: haloMotion.interpolate({ inputRange: [0, 1], outputRange: [1, 1.13] }) }],
        }]}
      />
      <Animated.View
        pointerEvents="none"
        style={[styles.ambientGlow, styles.ambientBottom, {
          opacity: haloMotion.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0.78] }),
          transform: [{ scale: haloMotion.interpolate({ inputRange: [0, 1], outputRange: [1.12, 0.95] }) }],
        }]}
      />
      <View pointerEvents="none" style={styles.topRibbon}>
        <LinearGradient
          colors={['rgba(255,125,21,0.20)', 'rgba(255,125,21,0.015)', 'transparent']}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardContainer}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="always"
          showsVerticalScrollIndicator={false}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        >
          <Animated.View style={[styles.header, {
            opacity: entrance,
            transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
          }]}>
            <View style={styles.brandRow}>
              <View style={styles.brandLogoShell}>
                <LinearGradient
                  colors={['#FFB14D', '#FF7900', '#F04E1E']}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                  style={styles.logo}
                >
                  <Ionicons name="flash" color="#FFFFFF" size={30} />
                </LinearGradient>
              </View>
              <View style={styles.brandTextWrap}>
                <Text style={styles.brand}>MESSAY</Text>
                <Text style={styles.tagline}>L'EXCELLENCE EN MOUVEMENT</Text>
              </View>
            </View>

            <View style={styles.eyebrow}>
              <View style={styles.eyebrowDot}/>
              <Text style={styles.eyebrowText}>VOTRE ESPACE PERSONNEL</Text>
            </View>
          </Animated.View>

          <Animated.View style={[styles.cardShell, {
            opacity: cardEntrance,
            transform: [{ translateY: cardEntrance.interpolate({ inputRange: [0, 1], outputRange: [36, 0] }) },
              { scale: cardEntrance.interpolate({ inputRange: [0, 1], outputRange: [0.975, 1] }) }],
          }]}>
            <LinearGradient
              colors={['rgba(255,255,255,0.12)', 'rgba(255,139,31,0.33)', 'rgba(107,135,203,0.16)']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
              style={styles.cardBorder}
            >
              <LinearGradient
                colors={['#1A233A', '#10182A', '#0D1425']}
                locations={[0, 0.5, 1]}
                style={styles.card}
              >
                <LinearGradient
                  colors={['#FFAD45', '#FF7416', 'transparent']}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                  style={styles.cardAccent}
                />
                <View style={styles.welcomeIcon}>
                  <Ionicons name="sparkles-outline" size={17} color="#FFAB4A" />
                </View>
                <Text style={styles.welcome}>Heureux de vous revoir<Text style={styles.orangeDot}>.</Text></Text>
                <Text style={styles.welcomeSub}>Connectez-vous pour reprendre votre voyage.</Text>

                <View style={styles.field}>
                  <Text style={styles.label}>NUMÉRO DE TÉLÉPHONE</Text>
                  <View style={[styles.inputBox, focusedField === 'phone' && styles.inputFocus]}>
                    <View style={styles.iconBox}>
                      <Ionicons name="call-outline" size={19} color="#FF9C38" />
                    </View>
                    <Text style={styles.prefix}>+225</Text>
                    <View style={styles.sep} />
                    <TextInput
                      style={styles.input}
                      placeholder="07 00 00 00 00"
                      placeholderTextColor="#758199"
                      value={telephone}
                      onChangeText={setTelephone}
                      onFocus={() => setFocusedField('phone')}
                      onBlur={() => setFocusedField(null)}
                      keyboardType="phone-pad"
                      returnKeyType="next"
                      textContentType="telephoneNumber"
                      autoComplete="tel"
                      autoCorrect={false}
                      maxLength={20}
                      editable={!loading}
                      showSoftInputOnFocus={true}
                      autoCapitalize="none"
                      accessibilityLabel="Numéro de téléphone"
                    />
                  </View>
                </View>

                <View style={styles.field}>
                  <Text style={styles.label}>MOT DE PASSE</Text>
                  <View style={[styles.inputBox, focusedField === 'password' && styles.inputFocus]}>
                    <View style={styles.iconBox}>
                      <Ionicons name="lock-closed-outline" size={20} color="#FF9C38" />
                    </View>
                    <TextInput
                      style={styles.input}
                      placeholder="••••••••"
                      placeholderTextColor="#758199"
                      value={password}
                      onChangeText={setPassword}
                      onFocus={() => setFocusedField('password')}
                      onBlur={() => setFocusedField(null)}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      textContentType="password"
                      autoComplete="current-password"
                      editable={!loading}
                      showSoftInputOnFocus={true}
                      accessibilityLabel="Mot de passe"
                    />
                    <TouchableOpacity
                      onPress={() => setShowPassword((previous) => !previous)}
                      hitSlop={12}
                      style={styles.eyeButton}
                      accessibilityRole="button"
                      accessibilityLabel={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    >
                      <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={22} color="#A6B2CC" />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.actions}>
                  <TouchableOpacity
                    onPress={() => router.push('/register')}
                    disabled={isBusy}
                    accessibilityRole="button"
                    accessibilityLabel="Créer un compte"
                  >
                    <Text style={styles.linkLeft}>Créer un compte</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => Alert.alert('Mot de passe oublié', 'Contactez le support MESSAY pour obtenir de l’aide.')}
                    disabled={isBusy}
                    accessibilityRole="button"
                  >
                    <Text style={styles.linkRight}>Mot de passe oublié ?</Text>
                  </TouchableOpacity>
                </View>

                <Animated.View style={[styles.btnWrap, { transform: [{ scale: buttonScale }] }, isBusy && styles.btnDisabled]}>
                  <TouchableOpacity
                    onPress={handleLogin}
                    onPressIn={() => animateButton(true)}
                    onPressOut={() => animateButton(false)}
                    disabled={isBusy}
                    activeOpacity={1}
                    accessibilityRole="button"
                    accessibilityLabel="Se connecter"
                    style={styles.btnTouch}
                  >
                    <LinearGradient
                      colors={['#FFA526', '#FF8008', '#F4571F']}
                      start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                      style={styles.btn}
                    >
                      {isBusy ? <ActivityIndicator color="#FFFFFF" /> : (
                        <View style={styles.btnContent}>
                          <Text style={styles.btnText}>SE CONNECTER</Text>
                          <View style={styles.arrowCircle}>
                            <Ionicons name="arrow-forward" size={21} color="#FFFFFF" />
                          </View>
                        </View>
                      )}
                    </LinearGradient>
                  </TouchableOpacity>
                </Animated.View>

                <View style={styles.secure}>
                  <Ionicons name="shield-checkmark-outline" size={15} color="#88D5AD" />
                  <Text style={styles.secureText}>Connexion sécurisée</Text>
                </View>
              </LinearGradient>
            </LinearGradient>
          </Animated.View>
          <View style={styles.footer}>
            <View style={styles.footerLine} />
            <Text style={styles.footerText}>MESSAY  •  L'EXCELLENCE EN MOUVEMENT</Text>
            <View style={styles.footerLine} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#080D1B' },
  keyboardContainer: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 20, paddingTop: 32, paddingBottom: 34 },
  ambientGlow: { position: 'absolute', width: width * 1.1, height: width * 1.1, borderRadius: 999 },
  ambientTop: { top: -width * 0.42, left: -width * 0.40, backgroundColor: '#A7470B', opacity: 0.12 },
  ambientBottom: { bottom: -width * 0.45, right: -width * 0.45, backgroundColor: '#2B3872', opacity: 0.24 },
  topRibbon: { position: 'absolute', top: 0, left: 0, right: 0, height: 275 },
  header: { marginBottom: 27, paddingHorizontal: 8 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 15 },
  brandLogoShell: { padding: 4, borderRadius: 25, borderWidth: 1, borderColor: 'rgba(255,148,52,0.48)', backgroundColor: 'rgba(255,148,52,0.08)' },
  logo: { width: 66, height: 66, borderRadius: 19, alignItems: 'center', justifyContent: 'center', shadowColor: '#FF800D', shadowOpacity: 0.45, shadowRadius: 22, elevation: 10 },
  brandTextWrap: { flex: 1 },
  brand: { fontSize: 36, fontWeight: '900', letterSpacing: 2, color: '#FFFFFF' },
  tagline: { fontSize: 9, fontWeight: '800', letterSpacing: 1.25, color: '#C4CDDF', marginTop: 1 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 26 },
  eyebrowDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#FF921D', shadowColor: '#FF921D', shadowRadius: 8, shadowOpacity: 0.8 },
  eyebrowText: { fontSize: 11, letterSpacing: 2.2, fontWeight: '800', color: '#FBB16D' },
  cardShell: { borderRadius: 31, shadowColor: '#FF761C', shadowRadius: 22, shadowOpacity: 0.15, elevation: 12 },
  cardBorder: { borderRadius: 31, padding: 1.5 },
  card: { borderRadius: 30, paddingHorizontal: 23, paddingTop: 26, paddingBottom: 23, overflow: 'hidden' },
  cardAccent: { height: 3, position: 'absolute', left: 0, right: 0, top: 0 },
  welcomeIcon: { height: 35, width: 35, borderRadius: 12, backgroundColor: 'rgba(255,139,30,0.11)', borderWidth: 1, borderColor: 'rgba(255,146,30,0.26)', justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  welcome: { fontSize: 25, fontWeight: '900', lineHeight: 32, color: '#FFFFFF', letterSpacing: -0.5 },
  orangeDot: { color: '#FF921D' },
  welcomeSub: { color: '#AAB7CD', fontSize: 13, marginTop: 7, marginBottom: 28, lineHeight: 19 },
  field: { marginBottom: 18 },
  label: { color: '#CBD4E4', fontSize: 10, fontWeight: '800', letterSpacing: 1.3, marginBottom: 10 },
  inputBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#090F1E', borderRadius: 17, height: 58, borderWidth: 1.2, borderColor: '#34425B', paddingHorizontal: 7 },
  inputFocus: { borderColor: '#FFA344', backgroundColor: '#111B2D', shadowColor: '#FF8B26', shadowOpacity: 0.19, shadowRadius: 12 },
  iconBox: { width: 42, height: 42, borderRadius: 12, backgroundColor: '#2B231E', borderWidth: 1, borderColor: 'rgba(255,145,37,0.11)', justifyContent: 'center', alignItems: 'center', marginRight: 11 },
  prefix: { fontSize: 17, fontWeight: '800', color: '#FFFFFF' },
  sep: { height: 24, width: 1, backgroundColor: '#3A4760', marginHorizontal: 12 },
  input: { flex: 1, minWidth: 0, height: 48, alignSelf: 'center', color: '#FFFFFF', fontSize: 15, fontWeight: '600', paddingVertical: 0 },
  eyeButton: { paddingVertical: 10, paddingHorizontal: 7 },
  actions: { marginTop: 4, marginBottom: 25, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  linkLeft: { color: '#F2F5FC', fontWeight: '700', fontSize: 12 },
  linkRight: { color: '#FFAD52', fontWeight: '800', fontSize: 12 },
  btnWrap: { borderRadius: 19, overflow: 'hidden', shadowColor: '#FF7A0D', shadowOpacity: 0.45, shadowRadius: 18, elevation: 9 },
  btnDisabled: { opacity: 0.58 },
  btnTouch: { borderRadius: 19, overflow: 'hidden' },
  btn: { height: 61, justifyContent: 'center', paddingHorizontal: 17 },
  btnContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900', letterSpacing: 1.15 },
  arrowCircle: { position: 'absolute', right: 0, width: 35, height: 35, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(255,255,255,0.40)', backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  secure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 17, gap: 7 },
  secureText: { color: '#A8B7CC', fontSize: 11, fontWeight: '600' },
  footer: { alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 9, marginTop: 27 },
  footerLine: { height: 1, width: 18, backgroundColor: '#4D5972' },
  footerText: { color: '#7F8DA6', fontSize: 9, fontWeight: '700', letterSpacing: 1.1 },
});
