import { Pool } from 'pg';
import { readFileSync } from 'node:fs';

const DATABASE = 'messay_preprod_clone';
const USER = 'messay_finance_api_local';

export interface FinanceIncidentFilters {
  page: number;
  limit: number;
  companyId?: string;
}

export async function lireIncidentsFinanciersLocaux(
  filters: FinanceIncidentFilters,
) {
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.MESSAY_ADMIN_FINANCE_LOCAL_ENABLED !== 'true'
  ) {
    throw new Error('FINANCE_LOCALE_DESACTIVEE');
  }

  const passwordFile =
    process.env.MESSAY_FINANCE_LOCAL_PASSWORD_FILE;

  if (!passwordFile) {
    throw new Error('MOT_DE_PASSE_LOCAL_ABSENT');
  }

  const password = readFileSync(passwordFile, 'utf8').trim();

  const pool = new Pool({
    host: '127.0.0.1',
    port: 54322,
    database: DATABASE,
    user: USER,
    password,
    max: 2,
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 1000,
    ssl: false,
  });

  try {
    const client = await pool.connect();

    try {
      await client.query('BEGIN READ ONLY');

      const identity = await client.query(
        'SELECT current_database() AS db, current_user AS username',
      );

      if (
        identity.rows[0]?.db !== DATABASE ||
        identity.rows[0]?.username !== USER
      ) {
        throw new Error('CIBLE_FINANCIERE_INVALIDE');
      }

      const params: unknown[] = [];
      let companyCondition = '';

      if (filters.companyId) {
        params.push(filters.companyId);
        companyCondition = `AND company_id = $${params.length}::uuid`;
      }

      const where = `
        WHERE provider = 'GENIUSPAY'
          AND (
            issuance_status = 'RECONCILE'
            OR financial_status = 'REVIEW'
          )
          ${companyCondition}
      `;

      const count = await client.query(
        `SELECT COUNT(*)::integer AS total
         FROM public.messay_interurbain_payment_intents
         ${where}`,
        params,
      );

      const offset = (filters.page - 1) * filters.limit;

      const result = await client.query(
        `SELECT
          id,
          company_id,
          amount_xof::double precision AS amount_xof,
          currency,
          provider_reference,
          provider_transaction_id,
          checkout_state,
          financial_status,
          issuance_status,
          review_reason,
          paid_at,
          updated_at,
          ticket_id
        FROM public.messay_interurbain_payment_intents
        ${where}
        ORDER BY updated_at DESC, id DESC
        LIMIT $${params.length + 1}
        OFFSET $${params.length + 2}`,
        [...params, filters.limit, offset],
      );

      await client.query('COMMIT');

      return {
        items: result.rows,
        total: count.rows[0]?.total ?? 0,
        page: filters.page,
        limit: filters.limit,
        read_only: true as const,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}
