import { Pool } from 'pg';
import { nanoid } from 'nanoid';

export type BillingAccount = {
  account_id: string;
  account_email: string;
  company_name: string;
  plan: string;
  seats: number;
  billing_status: string;
  checkout_status: string | null;
  created_at: string;
  updated_at: string;
};

export type BillingEvent = {
  event_id: string;
  account_id: string;
  event_type: string;
  description: string;
  amount_cents: number;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type BillingStatus = {
  accounts: BillingAccount[];
  events: BillingEvent[];
  metrics: {
    total_accounts: number;
    active_checkouts: number;
    total_events: number;
    monthly_recurring_revenue_cents: number;
  };
};

export type BillingStore = {
  init(): Promise<void>;
  createAccount(input: { account_email: string; company_name: string; plan: string }): Promise<BillingAccount>;
  startCheckout(input: { account_id: string; plan: string; seats: number }): Promise<{ account: BillingAccount; event: BillingEvent }>;
  getStatus(): Promise<BillingStatus>;
  close?(): Promise<void>;
};

const planPrices: Record<string, number> = {
  starter: 2900,
  pro: 9900,
  scale: 24900
};

function nowIso() {
  return new Date().toISOString();
}

function priceFor(plan: string, seats = 1) {
  return (planPrices[plan] ?? planPrices.pro) * Math.max(1, seats);
}

function sortEvents(events: BillingEvent[]) {
  return [...events].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function computeMetrics(accounts: BillingAccount[], events: BillingEvent[]) {
  return {
    total_accounts: accounts.length,
    active_checkouts: accounts.filter((account) => account.billing_status === 'payment_ready').length,
    total_events: events.length,
    monthly_recurring_revenue_cents: accounts.reduce((sum, account) => {
      if (account.billing_status !== 'payment_ready') return sum;
      return sum + priceFor(account.plan, account.seats);
    }, 0)
  };
}

export function createMemoryStore(): BillingStore {
  const accounts = new Map<string, BillingAccount>();
  const events: BillingEvent[] = [];

  return {
    async init() {},
    async createAccount(input) {
      const timestamp = nowIso();
      const account: BillingAccount = {
        account_id: `acct_${nanoid(12)}`,
        account_email: input.account_email,
        company_name: input.company_name,
        plan: input.plan,
        seats: 1,
        billing_status: 'account_created',
        checkout_status: null,
        created_at: timestamp,
        updated_at: timestamp
      };
      const event: BillingEvent = {
        event_id: `evt_${nanoid(12)}`,
        account_id: account.account_id,
        event_type: 'account_created',
        description: `${account.company_name} started the ${account.plan} plan`,
        amount_cents: 0,
        metadata: { plan: account.plan, account_email: account.account_email },
        created_at: timestamp
      };
      accounts.set(account.account_id, account);
      events.push(event);
      return account;
    },
    async startCheckout(input) {
      const existing = accounts.get(input.account_id);
      if (!existing) {
        throw Object.assign(new Error('Billing account not found'), { statusCode: 404 });
      }
      const timestamp = nowIso();
      const account: BillingAccount = {
        ...existing,
        plan: input.plan,
        seats: input.seats,
        billing_status: 'payment_ready',
        checkout_status: 'payment_ready',
        updated_at: timestamp
      };
      const event: BillingEvent = {
        event_id: `evt_${nanoid(12)}`,
        account_id: input.account_id,
        event_type: 'checkout_payment_ready',
        description: `Checkout prepared for ${input.seats} ${input.plan} seats`,
        amount_cents: priceFor(input.plan, input.seats),
        metadata: { plan: input.plan, seats: input.seats, payment_mode: 'canary' },
        created_at: timestamp
      };
      accounts.set(account.account_id, account);
      events.push(event);
      return { account, event };
    },
    async getStatus() {
      const accountList = [...accounts.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
      const eventList = sortEvents(events);
      return { accounts: accountList, events: eventList, metrics: computeMetrics(accountList, eventList) };
    }
  };
}

export function createPostgresStore(databaseUrl: string): BillingStore {
  const pool = new Pool({ connectionString: databaseUrl, ssl: databaseUrl.includes('sslmode=disable') ? false : { rejectUnauthorized: false } });

  function mapAccount(row: Record<string, unknown>): BillingAccount {
    return {
      account_id: String(row.account_id),
      account_email: String(row.account_email),
      company_name: String(row.company_name),
      plan: String(row.plan),
      seats: Number(row.seats),
      billing_status: String(row.billing_status),
      checkout_status: row.checkout_status === null ? null : String(row.checkout_status),
      created_at: new Date(row.created_at as string).toISOString(),
      updated_at: new Date(row.updated_at as string).toISOString()
    };
  }

  function mapEvent(row: Record<string, unknown>): BillingEvent {
    return {
      event_id: String(row.event_id),
      account_id: String(row.account_id),
      event_type: String(row.event_type),
      description: String(row.description),
      amount_cents: Number(row.amount_cents),
      metadata: (row.metadata ?? {}) as Record<string, unknown>,
      created_at: new Date(row.created_at as string).toISOString()
    };
  }

  return {
    async init() {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS canary_billing_accounts (
          account_id TEXT PRIMARY KEY,
          account_email TEXT NOT NULL,
          company_name TEXT NOT NULL,
          plan TEXT NOT NULL,
          seats INTEGER NOT NULL DEFAULT 1,
          billing_status TEXT NOT NULL,
          checkout_status TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS canary_billing_events (
          event_id TEXT PRIMARY KEY,
          account_id TEXT NOT NULL REFERENCES canary_billing_accounts(account_id) ON DELETE CASCADE,
          event_type TEXT NOT NULL,
          description TEXT NOT NULL,
          amount_cents INTEGER NOT NULL DEFAULT 0,
          metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
    },
    async createAccount(input) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const accountId = `acct_${nanoid(12)}`;
        const eventId = `evt_${nanoid(12)}`;
        const accountResult = await client.query(
          `INSERT INTO canary_billing_accounts (account_id, account_email, company_name, plan, seats, billing_status, checkout_status)
           VALUES ($1, $2, $3, $4, 1, 'account_created', NULL)
           RETURNING *`,
          [accountId, input.account_email, input.company_name, input.plan]
        );
        await client.query(
          `INSERT INTO canary_billing_events (event_id, account_id, event_type, description, amount_cents, metadata)
           VALUES ($1, $2, 'account_created', $3, 0, $4::jsonb)`,
          [eventId, accountId, `${input.company_name} started the ${input.plan} plan`, JSON.stringify({ plan: input.plan, account_email: input.account_email })]
        );
        await client.query('COMMIT');
        return mapAccount(accountResult.rows[0]);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    async startCheckout(input) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const accountResult = await client.query(
          `UPDATE canary_billing_accounts
           SET plan = $2, seats = $3, billing_status = 'payment_ready', checkout_status = 'payment_ready', updated_at = NOW()
           WHERE account_id = $1
           RETURNING *`,
          [input.account_id, input.plan, input.seats]
        );
        if (accountResult.rowCount === 0) {
          throw Object.assign(new Error('Billing account not found'), { statusCode: 404 });
        }
        const eventResult = await client.query(
          `INSERT INTO canary_billing_events (event_id, account_id, event_type, description, amount_cents, metadata)
           VALUES ($1, $2, 'checkout_payment_ready', $3, $4, $5::jsonb)
           RETURNING *`,
          [`evt_${nanoid(12)}`, input.account_id, `Checkout prepared for ${input.seats} ${input.plan} seats`, priceFor(input.plan, input.seats), JSON.stringify({ plan: input.plan, seats: input.seats, payment_mode: 'canary' })]
        );
        await client.query('COMMIT');
        return { account: mapAccount(accountResult.rows[0]), event: mapEvent(eventResult.rows[0]) };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    async getStatus() {
      const [accountResult, eventResult] = await Promise.all([
        pool.query('SELECT * FROM canary_billing_accounts ORDER BY created_at DESC'),
        pool.query('SELECT * FROM canary_billing_events ORDER BY created_at DESC')
      ]);
      const accounts = accountResult.rows.map(mapAccount);
      const events = eventResult.rows.map(mapEvent);
      return { accounts, events, metrics: computeMetrics(accounts, events) };
    },
    async close() {
      await pool.end();
    }
  };
}

export function createStoreFromEnv() {
  return process.env.DATABASE_URL ? createPostgresStore(process.env.DATABASE_URL) : createMemoryStore();
}
