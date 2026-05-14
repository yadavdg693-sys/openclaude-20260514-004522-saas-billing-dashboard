import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createMemoryStore } from '../src/store.js';

describe('SaaS billing dashboard canary API', () => {
  it('serves the operational dashboard at /', async () => {
    const app = createApp(createMemoryStore());
    const response = await request(app).get('/');

    expect(response.status).toBe(200);
    expect(response.text).toContain('SaaS Billing Dashboard');
    expect(response.text).toContain('Create Account / Start Plan');
    expect(response.text).toContain('Checkout / Payment');
    expect(response.text).toContain('Billing Status');
    expect(response.text).toContain('Billing Events');
    expect(response.text).toContain('Dashboard Metrics');
    expect(response.text).toContain('Billing Admin Actions');
  });

  it('reports health', async () => {
    const app = createApp(createMemoryStore());
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ ok: true, service: 'saas-billing-dashboard-canary' });
  });

  it('creates a canary billing account, starts checkout, and returns persisted status/events', async () => {
    const store = createMemoryStore();
    const app = createApp(store);

    const accountResponse = await request(app)
      .post('/api/canary-billing-accounts')
      .send({ account_email: 'billing@example.com', company_name: 'Billing Canary Inc', plan: 'pro' });

    expect(accountResponse.status).toBe(201);
    expect(accountResponse.body.account).toMatchObject({
      account_email: 'billing@example.com',
      company_name: 'Billing Canary Inc',
      plan: 'pro',
      billing_status: 'account_created'
    });
    expect(accountResponse.body.account.account_id).toBeTruthy();

    const checkoutResponse = await request(app)
      .post('/api/canary-checkout')
      .send({ account_id: accountResponse.body.account.account_id, plan: 'pro', seats: 5 });

    expect(checkoutResponse.status).toBe(200);
    expect(checkoutResponse.body.checkout).toMatchObject({
      account_id: accountResponse.body.account.account_id,
      plan: 'pro',
      seats: 5,
      checkout_status: 'payment_ready'
    });

    const statusResponse = await request(app).get('/api/canary-billing-status');

    expect(statusResponse.status).toBe(200);
    expect(statusResponse.body.metrics).toMatchObject({ total_accounts: 1, active_checkouts: 1, total_events: 2 });
    expect(statusResponse.body.accounts[0]).toMatchObject({
      account_email: 'billing@example.com',
      company_name: 'Billing Canary Inc',
      plan: 'pro',
      seats: 5,
      billing_status: 'payment_ready'
    });
    expect(statusResponse.body.events.map((event: { event_type: string }) => event.event_type)).toEqual([
      'checkout_payment_ready',
      'account_created'
    ]);
  });
});
