import { createApp } from '../src/app.js';
import { createStoreFromEnv } from '../src/store.js';

const store = createStoreFromEnv();
await store.init();
const app = createApp(store);
const server = app.listen(0);
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Could not start local verification server');
const baseUrl = `http://127.0.0.1:${address.port}`;

async function request(path: string, init?: RequestInit) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const contentType = response.headers.get('content-type') ?? '';
  const body = contentType.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) throw new Error(`${path} failed with ${response.status}: ${JSON.stringify(body)}`);
  return body;
}

try {
  const home = await request('/');
  if (typeof home !== 'string' || !home.includes('SaaS Billing Dashboard') || !home.includes('Billing Admin Actions')) {
    throw new Error('Homepage did not include required dashboard text');
  }
  const health = await request('/api/health');
  const accountBody = await request('/api/canary-billing-accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account_email: 'billing@example.com', company_name: 'Billing Canary Inc', plan: 'pro' })
  });
  const accountId = accountBody.account.account_id;
  const checkout = await request('/api/canary-checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account_id: accountId, plan: 'pro', seats: 5 })
  });
  const status = await request('/api/canary-billing-status');
  const proof = {
    baseUrl,
    health,
    account_id: accountId,
    checkout_status: checkout.checkout.checkout_status,
    metrics: status.metrics,
    account_proof: status.accounts.find((account: { account_id: string }) => account.account_id === accountId),
    event_types: status.events.filter((event: { account_id: string }) => event.account_id === accountId).map((event: { event_type: string }) => event.event_type)
  };
  console.log(JSON.stringify(proof, null, 2));
} finally {
  server.close();
  await store.close?.();
}
