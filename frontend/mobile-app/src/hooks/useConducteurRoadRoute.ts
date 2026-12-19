import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAuthStore } from '../store/authStore';
import type { Course } from '../services/courseService';
import {
  isRoadCoordinate,
  roadRouteService,
  type RoadCoordinate,
  type RoadRoute,
} from '../services/roadRouteService';

const MIN_INTERVAL_MS = 30000;
const MIN_MOVEMENT_METERS = 100;

type RouteState = {
  key: string;
  route: RoadRoute | null;
  loading: boolean;
  error: string | null;
};

function distanceMeters(
  a: RoadCoordinate,
  b: RoadCoordinate
): number {
  const rad = Math.PI / 180;

  const dLat = (b.latitude - a.latitude) * rad;
  const dLng = (b.longitude - a.longitude) * rad;

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) *
    Math.cos(b.latitude * rad) *
    Math.sin(dLng / 2) ** 2;

  return 6371000 * 2 *
    Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

export function useConducteurRoadRoute(
  course: Course | undefined,
  position: RoadCoordinate | null,
  driverId: string
) {
  const userId = useAuthStore(s => s.user?.id);
  const role = useAuthStore(s => s.user?.role);
  const authenticated = useAuthStore(s => s.isAuthenticated);

  const [foreground, setForeground] = useState(
    AppState.currentState === 'active'
  );

  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      state => setForeground(state === 'active')
    );

    return () => subscription.remove();
  }, []);

  const active =
    course?.statut === 'ACCEPTEE' ||
    course?.statut === 'EN_COURS';

  const destination = course && active
    ? {
        latitude: course.statut === 'ACCEPTEE'
          ? course.departLatitude
          : course.destinationLatitude,
        longitude: course.statut === 'ACCEPTEE'
          ? course.departLongitude
          : course.destinationLongitude,
      }
    : null;

  const enabled =
    process.env.EXPO_PUBLIC_MESSAY_TARGET_ENV === 'staging' &&
    authenticated &&
    role === 'CONDUCTEUR' &&
    Boolean(userId) &&
    Boolean(driverId) && course?.conducteurId === driverId &&
    active &&
    foreground &&
    isRoadCoordinate(position) &&
    isRoadCoordinate(destination);

  const key = enabled && course && destination
    ? JSON.stringify([
        userId,
        course.id,
        course.conducteurId,
        course.statut,
        destination.latitude,
        destination.longitude,
      ])
    : '';

  const latest = useRef({
    key,
    position,
    destination,
  });

  latest.current = {
    key,
    position,
    destination,
  };

  const lastRequestAt = useRef(0);
  const busy = useRef(false);

  const [state, setState] = useState<RouteState>({
    key: '',
    route: null,
    loading: false,
    error: null,
  });

  useEffect(() => {
    if (!key) {
      setState({
        key: '',
        route: null,
        loading: false,
        error: null,
      });
      return;
    }

    let alive = true;
    let controller: AbortController | null = null;
    let lastOrigin: RoadCoordinate | null = null;
    let succeeded = false;

    setState({
      key,
      route: null,
      loading: false,
      error: null,
    });

    const calculate = async () => {
      const current = latest.current;

      if (
        !alive ||
        busy.current ||
        current.key !== key ||
        AppState.currentState !== 'active' ||
        !isRoadCoordinate(current.position) ||
        !isRoadCoordinate(current.destination)
      ) return;

      const session = useAuthStore.getState();

      if (
        !session.isAuthenticated ||
        !session.accessToken ||
        session.user?.id !== userId ||
        session.user?.role !== 'CONDUCTEUR'
      ) return;

      const origin = { ...current.position };
      const target = { ...current.destination };

      if (distanceMeters(origin, target) < 5) {
        succeeded = false;
        lastOrigin = null;
        setState({
          key,
          route: null,
          loading: false,
          error: null,
        });
        return;
      }

      if (
        Date.now() - lastRequestAt.current <
        MIN_INTERVAL_MS
      ) return;

      if (
        succeeded &&
        lastOrigin &&
        distanceMeters(lastOrigin, origin) <
          MIN_MOVEMENT_METERS
      ) return;

      busy.current = true;
      lastRequestAt.current = Date.now();

      const request = new AbortController();
      controller = request;

      setState(previous => ({
        key,
        route: previous.key === key
          ? previous.route
          : null,
        loading: true,
        error: null,
      }));

      try {
        const route = await roadRouteService.getRoute(
          origin,
          target,
          request.signal
        );

        if (
          !alive ||
          request.signal.aborted ||
          latest.current.key !== key ||
          useAuthStore.getState().user?.id !== userId ||
          !useAuthStore.getState().isAuthenticated
        ) return;

        lastOrigin = origin;
        succeeded = true;

        setState({
          key,
          route,
          loading: false,
          error: null,
        });
      } catch {
        if (
          !alive ||
          request.signal.aborted ||
          latest.current.key !== key ||
          useAuthStore.getState().user?.id !== userId ||
          !useAuthStore.getState().isAuthenticated
        ) return;

        succeeded = false;

        setState({
          key,
          route: null,
          loading: false,
          error: 'Itinéraire temporairement indisponible.',
        });
      } finally {
        busy.current = false;
      }
    };

    void calculate();

    const timer = setInterval(() => {
      void calculate();
    }, 5000);

    return () => {
      alive = false;
      clearInterval(timer);
      controller?.abort();
    };
  }, [key, userId]);

  return {
    route: key && state.key === key
      ? state.route
      : null,
    loading: Boolean(
      key && state.key === key && state.loading
    ),
    error: key && state.key === key
      ? state.error
      : null,
  };
}
