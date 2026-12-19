import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MapView, {
  Marker,
  Polyline,
  PROVIDER_GOOGLE,
  type LatLng,
} from 'react-native-maps';
import { useConducteurRoadRoute } from '../hooks/useConducteurRoadRoute';
import type { Course } from '../services/courseService';

type Props = {
  courses: Course[];
  driverId: string;
  position: LatLng | null;
};

function coordinate(
  latitude: unknown,
  longitude: unknown,
): LatLng | null {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) return null;

  return { latitude, longitude };
}

export default function ConducteurRadarMap({ courses, driverId, position }: Props) {
  const mapRef = useRef<MapView>(null);
  const [mapReady, setMapReady] = useState(false);
  const lastFrameKey = useRef('');

  const activeCourse = courses.find(
    c => c.conducteurId === driverId && (c.statut === 'ACCEPTEE' || c.statut === 'EN_COURS'),
  );

  const availableCourses = courses.filter(
    c => c.statut === 'EN_ATTENTE',
  );

  const driverPosition = activeCourse ? position : null;
  const { route, loading, error } = useConducteurRoadRoute(activeCourse, driverPosition, driverId);

  const markers = useMemo(() => {
    const result: {
      id: string;
      title: string;
      position: LatLng;
      color: string;
    }[] = [];

    const displayed = courses.filter(
      c => c.statut === 'EN_ATTENTE' ||
           c.statut === 'ACCEPTEE' ||
           c.statut === 'EN_COURS',
    );

    for (const course of displayed) {
      const departure = coordinate(
        course.departLatitude,
        course.departLongitude,
      );

      if (departure) {
        result.push({
          id: course.id + '-departure',
          title: 'Départ du passager',
          position: departure,
          color: '#16A34A',
        });
      }

      if (course.statut !== 'EN_ATTENTE') {
        const destination = coordinate(
          course.destinationLatitude,
          course.destinationLongitude,
        );

        if (destination) {
          result.push({
            id: course.id + '-destination',
            title: 'Destination',
            position: destination,
            color: '#EA580C',
          });
        }
      }
    }

    return result;
  }, [courses]);

  const center = driverPosition ??
    markers[0]?.position ??
    { latitude: 5.3484, longitude: -4.0305 };

  const recenter = () => {
    const points = markers.map(m => m.position);

    if (driverPosition) points.push(driverPosition);

    if (points.length > 1) {
      mapRef.current?.fitToCoordinates(points, {
        edgePadding: {
          top: 50,
          right: 50,
          bottom: 50,
          left: 50,
        },
        animated: true,
      });
    } else {
      mapRef.current?.animateToRegion({
        ...center,
        latitudeDelta: 0.035,
        longitudeDelta: 0.035,
      }, 500);
    }
  };

  const frameKey = JSON.stringify({
    active: activeCourse?.id ?? null,
    markers: markers.map(marker => [
      marker.id,
      marker.position.latitude,
      marker.position.longitude,
    ]),
    hasDriverPosition: Boolean(driverPosition),
  });

  useEffect(() => {
    if (!mapReady || lastFrameKey.current === frameKey) return;

    lastFrameKey.current = frameKey;
    recenter();
  }, [mapReady, frameKey, recenter]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Ionicons
          name="navigate-circle"
          size={26}
          color="#FF6B35"
        />
        <View style={styles.headerText}>
          <Text style={styles.title}>Radar GPS</Text>
          <Text style={styles.subtitle}>
            {activeCourse
              ? 'Course active'
              : availableCourses.length + ' demande(s) disponible(s)'}
          </Text>
        </View>
      </View>

      <View style={styles.mapContainer}>
        <View
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
        <MapView
          ref={mapRef}
          provider={
            Platform.OS === 'android'
              ? PROVIDER_GOOGLE
              : undefined
          }
          style={StyleSheet.absoluteFill}
          initialRegion={{
            ...center,
            latitudeDelta: 0.045,
            longitudeDelta: 0.045,
          }}
          showsMyLocationButton={false}
          showsUserLocation={false}
          toolbarEnabled={false}
          scrollEnabled={false}
          zoomEnabled={false}
          rotateEnabled={false}
          pitchEnabled={false}
          mapType="standard"
          onMapLoaded={() => setMapReady(true)}
          onMapReady={() => setMapReady(true)}
        >
          {route && <Polyline coordinates={route.coordinates} strokeColor="#2563EB" strokeWidth={5} />}
          {markers.map(marker => (
            <Marker
              key={marker.id}
              coordinate={marker.position}
              title={marker.title}
              pinColor={marker.color}
            />
          ))}

          {driverPosition && (
            <Marker
              coordinate={driverPosition}
              title="Dernière position du conducteur"
              pinColor="#2563EB"
            />
          )}
        </MapView>
        </View>

        <TouchableOpacity
          style={styles.recenter}
          onPress={recenter}
          accessibilityLabel="Recentrer la carte"
        >
          <Ionicons
            name="locate"
            size={24}
            color="#0F172A"
          />
        </TouchableOpacity>
      </View>

      {activeCourse && <View style={styles.footer}>
        <Text style={styles.gpsText}>
          {activeCourse.statut === 'ACCEPTEE' ? 'Vers le passager' : 'Vers la destination'}
          {' • '}{loading ? 'Calcul en cours…' : error ?? (route ? `${(route.distanceMeters / 1000).toFixed(1)} km • ${Math.ceil(route.durationSeconds / 60)} min estimées` : 'Itinéraire non disponible')}
        </Text>
      </View>}
      <View style={styles.footer}>
        <View style={[
          styles.dot,
          {
            backgroundColor: driverPosition
              ? '#2563EB'
              : '#F59E0B',
          },
        ]} />
        <Text style={styles.gpsText}>
          {driverPosition
            ? 'Dernière position enregistrée • fraîcheur non vérifiée'
            : activeCourse
              ? 'En attente de la position GPS du conducteur'
              : 'Suivi GPS inactif hors course'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 10,
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  subtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 3,
  },
  mapContainer: {
    height: 240,
    backgroundColor: '#E2E8F0',
  },
  recenter: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    backgroundColor: '#FFFFFF',
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 14,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  gpsText: {
    flex: 1,
    color: '#64748B',
    fontSize: 12,
    fontWeight: '500',
  },
});
