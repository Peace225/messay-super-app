import {
  getGeniusPayInboxProductionClient,
} from './messayGeniusPayInboxProduction.client';

import {
  executerCycleGeniusPayOrchestre,
} from './messayGeniusPayWorkersOrchestrator.service';

const REQUIRED_FLAGS = [
  'MESSAY_LIVE_PAYMENT_BACKEND_READY',
  'MESSAY_GENIUSPAY_RECONCILIATION_ENABLED',
  'MESSAY_GENIUSPAY_INBOX_ENABLED',
  'MESSAY_GENIUSPAY_WORKER_ENABLED',
  'MESSAY_GENIUSPAY_REFERENCE_RECOVERY_WORKER_ENABLED',
  'MESSAY_GENIUSPAY_ORCHESTRATION_ENABLED',
] as const;

const INTERVAL_MS = 15_000;

let timer: ReturnType<typeof setTimeout> | null = null;
let activeCycle: Promise<void> | null = null;
let stopping = false;
let started = false;

function enabled(): boolean {
  return (
    process.env.NODE_ENV === 'production' &&
    process.env.MESSAY_GENIUSPAY_API_SCHEDULER_ENABLED === 'true' &&
    REQUIRED_FLAGS.every(
      (flag) => process.env[flag] === 'true',
    )
  );
}

export function demarrerMessayGeniusPayScheduler(): void {
  if (started || stopping) return;

  if (!enabled()) {
    console.log('MESSAY_GENIUSPAY_SCHEDULER_DESACTIVE');
    return;
  }

  const db = getGeniusPayInboxProductionClient();

  if (!db) {
    console.error('MESSAY_GENIUSPAY_SCHEDULER_CLIENT_INDISPONIBLE');
    return;
  }

  started = true;

  function schedule(): void {
    if (stopping || !started) return;

    timer = setTimeout(() => {
      timer = null;

      if (stopping || activeCycle) return;

      if (!enabled()) {
        started = false;
        console.warn('MESSAY_GENIUSPAY_SCHEDULER_ARRETE');
        return;
      }

      const cycle = async (): Promise<void> => {
        try {
          const result = await executerCycleGeniusPayOrchestre(db!);

          const recovery = result.referenceRecovery;
          const finance = result.financialReconciliation;

          if (
            recovery.inspected > 0 ||
            (finance?.inspected ?? 0) > 0
          ) {
            console.log('MESSAY_GENIUSPAY_CYCLE', {
              recoveryInspected: recovery.inspected,
              financialInspected: finance?.inspected ?? 0,
              emitted: finance?.emitted ?? 0,
              alreadyIssued: finance?.alreadyIssued ?? 0,
              review: finance?.review ?? 0,
              skippedReason: result.skippedReason,
            });
          }
        } catch (error: unknown) {
          console.error('MESSAY_GENIUSPAY_SCHEDULER_ERROR', {
            message:
              error instanceof Error
                ? error.message
                : 'UNKNOWN',
          });
        }
      };

      // Conserver la promesse jusqu'à la fin du cycle.
      const task = cycle();
      activeCycle = task;

      void task.then(() => {
        if (activeCycle === task) {
          activeCycle = null;
        }

        if (!stopping && started) {
          schedule();
        }
      });
    }, INTERVAL_MS);
  }

  console.log('MESSAY_GENIUSPAY_SCHEDULER_DEMARRE');
  schedule();
}

/**
 * Interdit les nouveaux cycles et attend le traitement actif.
 *
 * Ne garantit pas la fin du traitement en cas d'arrêt forcé
 * du processus : les baux SQL doivent permettre sa reprise.
 */
export async function arreterMessayGeniusPayScheduler(): Promise<void> {
  stopping = true;
  started = false;

  if (timer) {
    clearTimeout(timer);
    timer = null;
  }

  if (activeCycle) {
    console.log('MESSAY_GENIUSPAY_ATTENTE_CYCLE_ACTIF');
    await activeCycle;
  }

  console.log('MESSAY_GENIUSPAY_SCHEDULER_ARRETE');
}
