import {
  Router,
  type Request,
  type Response,
  type NextFunction,
} from 'express';
import { UserRole } from '@prisma/client';
import prisma from '../config/database';
import { authenticate, authorize } from '../middleware/auth';
import { getGeniusPayInboxProductionClient } from '../services/messayGeniusPayInboxProduction.client';
import { lireIncidentsFinanciersLocaux } from '../services/messayFinanceLocalReader.service';

const router = Router();
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

router.use(authenticate, authorize('ADMIN'));

router.use(async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const identity = req.user as {
      id?: string;
      userId?: string;
    } | undefined;

    const adminId = req.userId ?? identity?.userId ?? identity?.id;

    if (!adminId || !UUID.test(adminId)) {
      res.status(401).json({ code: 'ADMIN_NON_AUTHENTIFIE' });
      return;
    }

    const admin = await prisma.user.findUnique({
      where: { id: adminId },
      select: { role: true, isBlocked: true },
    });

    if (!admin || admin.isBlocked || admin.role !== UserRole.ADMIN) {
      res.status(403).json({ code: 'ACCES_FINANCE_REFUSE' });
      return;
    }

    next();
  } catch (error) {
    next(error);
  }
});

router.get('/incidents', async (
  req: Request,
  res: Response,
): Promise<void> => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.vary('Authorization');

  if (process.env.MESSAY_ADMIN_FINANCE_READ_ENABLED !== 'true') {
    res.status(503).json({ code: 'FINANCE_ADMIN_DESACTIVEE' });
    return;
  }

  const pageRaw = req.query.page ?? '1';
  const limitRaw = req.query.limit ?? '25';
  const companyRaw = req.query.company_id;

  const validPositiveInteger = (value: unknown): value is string =>
    typeof value === 'string' &&
    /^[1-9][0-9]*$/.test(value) &&
    Number.isSafeInteger(Number(value));

  if (
    !validPositiveInteger(pageRaw) ||
    !validPositiveInteger(limitRaw) ||
    Number(pageRaw) > 10000 ||
    Number(limitRaw) > 50 ||
    (companyRaw !== undefined &&
      (typeof companyRaw !== 'string' || !UUID.test(companyRaw)))
  ) {
    res.status(400).json({ code: 'FILTRES_INVALIDES' });
    return;
  }

  const page = Number(pageRaw);
  const limit = Number(limitRaw);

  if (process.env.NODE_ENV !== 'production') {
    if (process.env.MESSAY_ADMIN_FINANCE_LOCAL_ENABLED !== 'true') {
      res.status(503).json({ code: 'FINANCE_LOCALE_DESACTIVEE' });
      return;
    }

    try {
      const result = await lireIncidentsFinanciersLocaux({
        page,
        limit,
        companyId: typeof companyRaw === 'string'
          ? companyRaw
          : undefined,
      });

      res.status(200).json(result);
    } catch {
      res.status(503).json({ code: 'FINANCE_LOCALE_INDISPONIBLE' });
    }
    return;
  }

  const db = getGeniusPayInboxProductionClient();

  if (!db) {
    res.status(503).json({ code: 'FINANCE_DB_INDISPONIBLE' });
    return;
  }

  try {
    let query = db
      .from('messay_interurbain_payment_intents')
      .select(
        [
          'id',
          'company_id',
          'amount_xof',
          'currency',
          'provider_reference',
          'provider_transaction_id',
          'checkout_state',
          'financial_status',
          'issuance_status',
          'review_reason',
          'paid_at',
          'updated_at',
          'ticket_id',
        ].join(','),
        { count: 'exact' },
      )
      .eq('provider', 'GENIUSPAY')
      .or(
        'issuance_status.eq.RECONCILE,financial_status.eq.REVIEW',
      );

    if (typeof companyRaw === 'string') {
      query = query.eq('company_id', companyRaw);
    }

    const { data, error, count } = await query
      .order('updated_at', { ascending: false })
      .order('id', { ascending: false })
      .range((page - 1) * limit, page * limit - 1);

    if (error) {
      console.error('[MESSAY/ADMIN/FINANCE] QUERY_FAILED', {
        code: error.code ?? 'DB_ERROR',
      });

      res.status(503).json({ code: 'INCIDENTS_INDISPONIBLES' });
      return;
    }

    res.status(200).json({
      items: data ?? [],
      total: count ?? 0,
      page,
      limit,
      read_only: true,
    });
  } catch {
    res.status(503).json({ code: 'INCIDENTS_INDISPONIBLES' });
  }
});

export default router;
