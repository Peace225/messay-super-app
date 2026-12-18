import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Alert, Platform } from 'react-native';

const TASK = 'MESSAY_TRICYCLE_BACKGROUND_GPS_V1';
const COURSE_KEY = 'messay:gps:active-course';
const USER_KEY = 'messay:gps:driver-user';

// Une génération invalide immédiatement les anciens démarrages.
let gpsRevision = 0;
let gpsQueue: Promise<void> = Promise.resolve();

function serializeGps(operation: () => Promise<void>): Promise<void> {
  const next = gpsQueue.then(operation, operation);
  gpsQueue = next.catch(() => undefined);
  return next;
}

async function stopIfCurrent(
  courseId: string,
  driverId: string,
  token: string
): Promise<void> {
  await serializeGps(async () => {
    const values = Object.fromEntries(
      await AsyncStorage.multiGet([
        COURSE_KEY, USER_KEY, 'accessToken',
      ])
    );

    // Une ancienne réponse HTTP ne doit jamais arrêter
    // une autre course ou une nouvelle session.
    if (
      values[COURSE_KEY] !== courseId ||
      values[USER_KEY] !== driverId ||
      values.accessToken !== token
    ) return;

    gpsRevision++;
    await stopTracking();
  });
}

const configuredApi = process.env.EXPO_PUBLIC_API_URL?.trim();
const target = process.env.EXPO_PUBLIC_MESSAY_TARGET_ENV?.trim();

const API_URL = configuredApi?.replace(/\/+$/, '') ?? '';

function validApi(): boolean {
  if (!API_URL) return false;
  try {
    const url = new URL(API_URL);
    return (
      url.protocol === 'https:' &&
      url.pathname === '/api' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      (
        target !== 'staging' ||
        API_URL === 'https://messay-api-staging.onrender.com/api'
      )
    );
  } catch {
    return false;
  }
}

function validCourseId(id: string): boolean {
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
}

async function stopNative(): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) {
    await Location.stopLocationUpdatesAsync(TASK);
  }
}

async function stopTracking(): Promise<void> {
  await AsyncStorage.multiRemove([COURSE_KEY, USER_KEY]);
  await stopNative();
}

// Definition globale, hors de tout composant React.
TaskManager.defineTask<{
  locations: Location.LocationObject[];
}>(TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length || !validApi()) return;

  const values = await AsyncStorage.multiGet([
    COURSE_KEY,
    USER_KEY,
    'accessToken',
    'user',
  ]);

  const stored = Object.fromEntries(values);
  const courseId = stored[COURSE_KEY];
  const driverId = stored[USER_KEY];
  const token = stored.accessToken;

  let user: { id?: string; role?: string } | null = null;

  try {
    user = stored.user ? JSON.parse(stored.user) : null;
  } catch {
    user = null;
  }

  if (
    !courseId ||
    !validCourseId(courseId) ||
    !driverId ||
    !token ||
    user?.id !== driverId ||
    user?.role !== 'CONDUCTEUR'
  ) {
    await stopTracking();
    return;
  }

  const location = data.locations[data.locations.length - 1];
  const { latitude, longitude, accuracy } = location.coords;

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    (accuracy !== null && accuracy > 100)
  ) return;

  try {
    const response = await fetch(
      `${API_URL}/courses/${courseId}/location`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          lat: latitude,
          lng: longitude,
        }),
      }
    );

    // Le serveur a refusé définitivement ce suivi.
    if ([401, 403, 404, 409].includes(response.status)) {
      await stopIfCurrent(courseId, driverId, token);
    }
  } catch {
    // Une panne réseau ne doit pas créer une file de positions anciennes.
    // La prochaine position pourra être envoyée normalement.
  }
});

// Information explicite avant toute demande GPS Android.
let gpsDisclosurePending: Promise<boolean> | null = null;
let gpsDisclosureKey: string | null = null;

async function requestGpsDisclosure(
  courseId: string,
  driverUserId: string,
  revision: number
): Promise<boolean> {
  const key = JSON.stringify([
    courseId,
    driverUserId,
    revision,
  ]);

  while (gpsDisclosurePending) {
    if (gpsDisclosureKey === key) {
      return gpsDisclosurePending;
    }

    await gpsDisclosurePending;

    if (revision !== gpsRevision) return false;
  }

  if (revision !== gpsRevision) return false;

  const pending = new Promise<boolean>((resolve) => {
    Alert.alert(
      'Localisation en arrière-plan',
      "MESSAY collecte votre position GPS pour permettre " +
      "au passager de suivre votre déplacement dès " +
      "l'acceptation de sa course et pendant le trajet, " +
      "même lorsque l'application est en arrière-plan " +
      "ou que votre écran est verrouillé.\n\n" +
      "Votre position est transmise au service MESSAY " +
      "pour le suivi de cette course. " +
      "Le suivi est arrêté à la fin de la course " +
      "ou lors de votre déconnexion.",
      [
        {
          text: 'Refuser',
          style: 'cancel',
          onPress: () => resolve(false),
        },
        {
          text: 'Accepter et continuer',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: false }
    );
  });

  gpsDisclosurePending = pending;
  gpsDisclosureKey = key;

  void pending.then(() => {
    if (gpsDisclosurePending === pending) {
      gpsDisclosurePending = null;
      gpsDisclosureKey = null;
    }
  });

  return pending;
}

export async function startTricycleBackgroundGps(
  courseId: string,
  driverUserId: string
): Promise<void> {
  if (Platform.OS !== 'android') return;

  if (!validApi() || !validCourseId(courseId) || !driverUserId) {
    throw new Error('Configuration GPS MESSAY invalide.');
  }

  const revision = ++gpsRevision;

  // Aucun ancien suivi pendant une nouvelle autorisation.
  await serializeGps(async () => {
    if (revision !== gpsRevision) return;
    await stopTracking();
  });

  if (revision !== gpsRevision) return;

  const consent = await requestGpsDisclosure(
    courseId,
    driverUserId,
    revision
  );

  if (revision !== gpsRevision) return;

  if (!consent) {
    await serializeGps(async () => {
      if (revision !== gpsRevision) return;
      await stopTracking();
    });
    return;
  }

  const foreground = await Location.requestForegroundPermissionsAsync();

  // Un arrêt ou une autre course a été demandé entre-temps.
  if (revision !== gpsRevision) return;

  if (foreground.status !== 'granted') {
    throw new Error('Permission GPS refusée.');
  }

  const background = await Location.requestBackgroundPermissionsAsync();

  if (revision !== gpsRevision) return;

  if (background.status !== 'granted') {
    throw new Error(
      'Permission de localisation arrière-plan refusée.'
    );
  }

  await serializeGps(async () => {
    if (revision !== gpsRevision) return;

    const current = Object.fromEntries(
      await AsyncStorage.multiGet([COURSE_KEY, USER_KEY])
    );

    const running =
      await Location.hasStartedLocationUpdatesAsync(TASK);

    if (revision !== gpsRevision) return;

    if (
      running &&
      current[COURSE_KEY] === courseId &&
      current[USER_KEY] === driverUserId
    ) return;

    await stopTracking();

    if (revision !== gpsRevision) return;

    await AsyncStorage.multiSet([
      [COURSE_KEY, courseId],
      [USER_KEY, driverUserId],
    ]);

    if (revision !== gpsRevision) {
      await stopTracking();
      return;
    }

    try {
      await Location.startLocationUpdatesAsync(TASK, {
        accuracy: Location.Accuracy.High,
        timeInterval: 3000,
        distanceInterval: 5,
        pausesUpdatesAutomatically: false,
        foregroundService: {
          notificationTitle: 'MESSAY — Course en cours',
          notificationBody:
            'Votre position est partagée avec le passager pendant la course.',
          notificationColor: '#E95320',
        },
      });

      if (revision !== gpsRevision) {
        await stopTracking();
      }
    } catch (error) {
      await stopTracking();
      throw error;
    }
  });
}

export async function stopTricycleBackgroundGps(): Promise<void> {
  gpsRevision++;
  await serializeGps(stopTracking);
}
