import 'dotenv/config';
import { createPostgresStore } from '../src/store.js';

if (!process.env.DATABASE_URL) {
  console.log(JSON.stringify({ skipped: true, reason: 'DATABASE_URL is not set' }, null, 2));
  process.exit(0);
}

const store = createPostgresStore(process.env.DATABASE_URL);
await store.init();
const account = await store.createAccount({ account_email: 'billing@example.com', company_name: 'Billing Canary Inc', plan: 'pro' });
await store.startCheckout({ account_id: account.account_id, plan: 'pro', seats: 5 });
const status = await store.getStatus();
await store.close?.();

console.log(JSON.stringify({
  database_url: 'postgresql://<redacted>',
  required_tables: ['canary_billing_accounts', 'canary_billing_events'],
  account_id: account.account_id,
  account_rows_for_canary_email: status.accounts.filter((row) => row.account_email === 'billing@example.com').length,
  event_rows_for_account: status.events.filter((row) => row.account_id === account.account_id).length,
  metrics: status.metrics
}, null, 2));
