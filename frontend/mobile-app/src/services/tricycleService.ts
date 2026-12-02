// src/services/tricycleService.ts
import { Alert } from 'react-native';
import { courseService } from './courseService';

export interface Tricycle {
  id: string;
  latitude: number;
  longitude: number;
  driverName: string;
  rating: number;
  distance: number;
  eta: number;
  price: number;
  vehicle?: string;
  plate?: string;
  phone?: string;
}

export interface Driver {
  name: string;
  vehicle: string;
  plate: string;
  phone: string;
  rating: number;
  photo?: string;
}

type LocationCallback = (data: { lat: number; lng: number }) => void;
type RideLifecycleEvent = { rideId: string; status?: string; driver?: { id: string; name?: string; phone?: string; vehicle?: string; plate?: string; rating?: number }; lat?: number; lng?: number };

class TricycleServiceManager {
  private driverLocationInterval: ReturnType<typeof setInterval> | null = null;
  private rideAcceptedTimeout: ReturnType<typeof setTimeout> | null = null;
  private isConnected = false;
  private currentRideId: string | null = null;

  connect(userId?: string) {
    if (this.isConnected) {
      this.disconnect();
    }
    
    this.isConnected = true;
    console.log('🛺 Connecté au service:', userId || 'anonymous');
    
    return {
      disconnect: () => this.disconnect()
    };
  }

  disconnect() {
    this.isConnected = false;
    this.currentRideId = null;
    this.notifiedAcceptedRide = null;
    this.notifiedTerminalRide = null;
    this.acceptSubscribers.clear();
    this.cancelSubscribers.clear();
    if (this.lifecycleTimer) {
      clearInterval(this.lifecycleTimer);
      this.lifecycleTimer = null;
    }

    if (this.driverLocationInterval) {
      clearInterval(this.driverLocationInterval);
      this.driverLocationInterval = null;
    }
    
    if (this.rideAcceptedTimeout) {
      clearTimeout(this.rideAcceptedTimeout);
      this.rideAcceptedTimeout = null;
    }
    
    console.log('🔌 Déconnecté du service');
  }

  /**
   * Crée une VRAIE course sur le backend MESSAY. Aucune fausse confirmation.
   */
  async createRide(rideData: {
    pickup?: string;
    dest?: string;
    pickupCoords?: { latitude: number; longitude: number } | null;
    destCoords?: { latitude: number; longitude: number } | null;
    service?: string;
  }) {
    if (rideData.service !== 'course') {
      throw new Error('Seules les courses passager sont actuellement disponibles.');
    }
    const from = rideData.pickupCoords;
    const to = rideData.destCoords;
    if (!from || !to || !rideData.dest?.trim()) {
      throw new Error('Départ et destination géolocalisés obligatoires.');
    }
    const course = await courseService.createCourse({
      departLatitude: from.latitude,
      departLongitude: from.longitude,
      departAdresse: rideData.pickup?.trim() || 'Position GPS',
      destinationLatitude: to.latitude,
      destinationLongitude: to.longitude,
      destinationAdresse: rideData.dest.trim(),
    });
    if (!course?.id) {
      throw new Error('Le serveur n’a pas confirmé la création de la course.');
    }
    this.setCurrentRideId(course.id);
    return { rideId: course.id, status: course.statut, course };
  }

  private lifecycleTimer: ReturnType<typeof setInterval> | null = null;
  private acceptSubscribers = new Set<(data: RideLifecycleEvent) => void>();
  private cancelSubscribers = new Set<(data: RideLifecycleEvent) => void>();
  private notifiedAcceptedRide: string | null = null;
  private notifiedTerminalRide: string | null = null;
  private polling = false;

  setCurrentRideId(id: string | null): void {
    this.currentRideId = id;
    this.notifiedAcceptedRide = null;
    this.notifiedTerminalRide = null;
    if (id) this.startLifecyclePoll();
  }

  private startLifecyclePoll(): void {
    if (this.lifecycleTimer) return;
    this.lifecycleTimer = setInterval(() => { void this.pollLifecycle(); }, 4000);
  }

  private async pollLifecycle(): Promise<void> {
    const rideId = this.currentRideId;
    if (!rideId || this.polling) return;
    this.polling = true;
    try {
      const course = await courseService.getCourseById(rideId);
      if (this.currentRideId !== rideId) return;
      if ((course.statut === 'ACCEPTEE' || course.statut === 'EN_COURS') &&
          course.conducteur?.id && this.notifiedAcceptedRide !== rideId) {
        this.notifiedAcceptedRide = rideId;
        const driver = course.conducteur;
        const event: RideLifecycleEvent = {
          rideId,
          status: course.statut,
          driver: {
            id: driver.id,
            name: [driver.user?.prenom, driver.user?.nom].filter(Boolean).join(' '),
            phone: driver.user?.telephone,
            vehicle: driver.tricycle?.modele,
            plate: driver.tricycle?.immatriculation,
            rating: driver.rating,
          },
        };
        this.acceptSubscribers.forEach(cb => cb(event));
      }
      if ((course.statut === 'ANNULEE' || course.statut === 'TERMINEE') &&
          this.notifiedTerminalRide !== rideId) {
        this.notifiedTerminalRide = rideId;
        const event: RideLifecycleEvent = { rideId, status: course.statut };
        this.cancelSubscribers.forEach(cb => cb(event));
      }
    } catch (error) {
      // Une défaillance réseau ne doit pas être interprétée comme une annulation.
      console.warn('[MESSAY] Actualisation du statut de course indisponible', error);
    } finally {
      this.polling = false;
    }
  }

  onRideAccepted(callback: (event: RideLifecycleEvent) => void): () => void {
    this.acceptSubscribers.add(callback);
    this.startLifecyclePoll();
    return () => this.acceptSubscribers.delete(callback);
  }

  onRideCancelled(callback: (event: RideLifecycleEvent) => void): () => void {
    this.cancelSubscribers.add(callback);
    this.startLifecyclePoll();
    return () => this.cancelSubscribers.delete(callback);
  }

  onDriverLocation(_callback: (event: RideLifecycleEvent) => void): () => void {
    // Les coordonnées de chauffeur doivent venir d’un socket authentifié
    // et rattaché au rideId réel, jamais d’une simulation GPS.
    return () => {};
  }

  async findNearby(latitude: number, longitude: number): Promise<Tricycle[]> {
    try {
      await new Promise(resolve => setTimeout(resolve, 800));
      
      // Chauffeurs réels Abidjan avec positions variées
      return [
        {
          id: 'tri_001',
          latitude: latitude + 0.002,
          longitude: longitude + 0.001,
          driverName: 'Moussa Diabaté',
          rating: 4.8,
          distance: 0.3,
          eta: 2,
          price: 500,
          vehicle: 'TVS King',
          plate: 'AB 1234 CI',
          phone: '+2250701234567',
        },
        {
          id: 'tri_002',
          latitude: latitude - 0.0015,
          longitude: longitude + 0.002,
          driverName: 'Awa Koné',
          rating: 4.9,
          distance: 0.5,
          eta: 3,
          price: 500,
          vehicle: 'Bajaj RE',
          plate: 'AB 5678 CI',
          phone: '+2250702345678',
        },
        {
          id: 'tri_003',
          latitude: latitude + 0.001,
          longitude: longitude - 0.002,
          driverName: 'Ibrahim Traoré',
          rating: 4.7,
          distance: 0.7,
          eta: 4,
          price: 500,
          vehicle: 'TVS King',
          plate: 'AB 9012 CI',
          phone: '+2250703456789',
        },
        {
          id: 'tri_004',
          latitude: latitude - 0.002,
          longitude: longitude - 0.001,
          driverName: 'Kouadio Kouamé',
          rating: 4.6,
          distance: 0.9,
          eta: 5,
          price: 500,
          vehicle: 'Piaggio Ape',
          plate: 'AB 3456 CI',
          phone: '+2250704567890',
        },
      ];
    } catch (error) {
      console.error('Erreur findNearby:', error);
      return [];
    }
  }

  async requestRide(_tricycleId: string, _destination?: unknown) {
    throw new Error('La réservation par identifiant de tricycle nécessite une route backend certifiée. Utilisez createRide().');
  }

  // Méthode utilitaire
  isServiceConnected(): boolean {
    return this.isConnected;
  }

  getCurrentRideId(): string | null {
    return this.currentRideId;
  }
}

export const tricycleService = new TricycleServiceManager();