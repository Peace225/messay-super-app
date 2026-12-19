import api from './api';
import { useAuthStore } from '../store/authStore';

export type RoadCoordinate = {
  latitude: number;
  longitude: number;
};

export type RoadRoute = {
  coordinates: RoadCoordinate[];
  distanceMeters: number;
  durationSeconds: number;
};

export function isRoadCoordinate(
  value: unknown
): value is RoadCoordinate {
  if (!value || typeof value !== 'object') return false;

  const point = value as Partial<RoadCoordinate>;

  return (
    typeof point.latitude === 'number' &&
    typeof point.longitude === 'number' &&
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    Math.abs(point.latitude) <= 90 &&
    Math.abs(point.longitude) <= 180
  );
}

function isPositiveNumber(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value > 0
  );
}

export function isRoadRoute(
  value: unknown
): value is RoadRoute {
  if (!value || typeof value !== 'object') return false;

  const route = value as Partial<RoadRoute>;

  return (
    isPositiveNumber(route.distanceMeters) &&
    isPositiveNumber(route.durationSeconds) &&
    Array.isArray(route.coordinates) &&
    route.coordinates.length >= 2 &&
    route.coordinates.length <= 50000 &&
    route.coordinates.every(isRoadCoordinate)
  );
}

export const roadRouteService = {
  async getRoute(
    origin: RoadCoordinate,
    destination: RoadCoordinate,
    signal?: AbortSignal
  ): Promise<RoadRoute> {
    if (
      process.env.EXPO_PUBLIC_MESSAY_TARGET_ENV !== 'staging' ||
      api.defaults.baseURL?.replace(/\/+$/, '') !==
        'https://messay-api-staging.onrender.com/api'
    ) {
      throw new Error('MESSAY_ROUTING_STAGING_ONLY');
    }

    if (
      !isRoadCoordinate(origin) ||
      !isRoadCoordinate(destination)
    ) {
      throw new Error('MESSAY_ROUTING_INVALID_COORDINATES');
    }

    if (
      origin.latitude === destination.latitude &&
      origin.longitude === destination.longitude
    ) {
      throw new Error('MESSAY_ROUTING_IDENTICAL_POINTS');
    }

    const session = useAuthStore.getState();
    const userId = session.user?.id;

    if (
      !session.isAuthenticated ||
      !session.accessToken ||
      !userId ||
      (
        session.user?.role !== 'CONDUCTEUR' &&
        session.user?.role !== 'USER'
      )
    ) {
      throw new Error('MESSAY_ROUTING_UNAUTHORIZED');
    }

    if (signal?.aborted) {
      throw new Error('MESSAY_ROUTING_CANCELLED');
    }

    const response = await api.post<unknown>(
      '/itineraires/route',
      {
        origin: {
          latitude: origin.latitude,
          longitude: origin.longitude,
        },
        destination: {
          latitude: destination.latitude,
          longitude: destination.longitude,
        },
      },
      {
        timeout: 20000,
        signal,
      }
    );

    const current = useAuthStore.getState();

    if (
      signal?.aborted ||
      !current.isAuthenticated ||
      !current.accessToken ||
      current.sessionEpoch !== session.sessionEpoch ||
      current.user?.id !== userId ||
      current.user?.role !== session.user?.role
    ) {
      throw new Error('MESSAY_ROUTING_SESSION_CHANGED');
    }

    if (!isRoadRoute(response.data)) {
      throw new Error('MESSAY_ROUTING_INVALID_RESPONSE');
    }

    return response.data;
  },
};
