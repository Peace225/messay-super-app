import { z } from 'zod';

const coordinateSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
}).strict();

export const roadRouteRequestSchema = z.object({
  origin: coordinateSchema,
  destination: coordinateSchema,
}).strict();

type Coordinate = z.infer<typeof coordinateSchema>;

export type RoadRoute = {
  coordinates: Coordinate[];
  distanceMeters: number;
  durationSeconds: number;
};

export class RoadRouteError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number
  ) {
    super(code);
    this.name = 'RoadRouteError';
  }
}

const providerResponseSchema = z.object({
  features: z.array(
    z.object({
      geometry: z.object({
        type: z.literal('LineString'),
        coordinates: z.array(
          z.tuple([
            z.number().finite().min(-180).max(180),
            z.number().finite().min(-90).max(90),
          ])
        ).min(2).max(50000),
      }),
      properties: z.object({
        summary: z.object({
          distance: z.number().finite().positive(),
          duration: z.number().finite().positive(),
        }),
      }),
    })
  ).min(1),
});

export async function fetchRoadRoute(
  origin: Coordinate,
  destination: Coordinate
): Promise<RoadRoute> {
  const input = roadRouteRequestSchema.safeParse({
    origin,
    destination,
  });

  if (!input.success) {
    throw new RoadRouteError('ROUTE_INVALID_COORDINATES', 400);
  }

  if (
    origin.latitude === destination.latitude &&
    origin.longitude === destination.longitude
  ) {
    throw new RoadRouteError('ROUTE_IDENTICAL_POINTS', 400);
  }

  const apiKey = process.env.OPENROUTESERVICE_API_KEY?.trim();

  if (!apiKey) {
    throw new RoadRouteError('ROUTE_PROVIDER_NOT_CONFIGURED', 503);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(
      'https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson',
      {
        method: 'POST',
        redirect: 'error',
        headers: {
          Authorization: apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/geo+json, application/json',
        },
        body: JSON.stringify({
          coordinates: [
            [origin.longitude, origin.latitude],
            [destination.longitude, destination.latitude],
          ],
          instructions: false,
        }),
        signal: controller.signal,
      }
    );

    if (response.status === 429) {
      throw new RoadRouteError('ROUTE_PROVIDER_RATE_LIMIT', 503);
    }

    if (!response.ok) {
      throw new RoadRouteError('ROUTE_PROVIDER_UNAVAILABLE', 502);
    }

    const parsed = providerResponseSchema.safeParse(
      await response.json()
    );

    if (!parsed.success) {
      throw new RoadRouteError('ROUTE_PROVIDER_INVALID_RESPONSE', 502);
    }

    const feature = parsed.data.features[0];

    if (!feature) {
      throw new RoadRouteError('ROUTE_NOT_FOUND', 502);
    }

    return {
      coordinates: feature.geometry.coordinates.map(
        ([longitude, latitude]) => ({
          latitude,
          longitude,
        })
      ),
      distanceMeters: feature.properties.summary.distance,
      durationSeconds: feature.properties.summary.duration,
    };
  } catch (error) {
    if (error instanceof RoadRouteError) {
      throw error;
    }

    if (controller.signal.aborted) {
      throw new RoadRouteError('ROUTE_PROVIDER_TIMEOUT', 504);
    }

    throw new RoadRouteError('ROUTE_PROVIDER_UNAVAILABLE', 502);
  } finally {
    clearTimeout(timer);
  }
}
