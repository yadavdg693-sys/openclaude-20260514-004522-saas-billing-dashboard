import express from 'express';
import { z } from 'zod';
import type { BillingStore } from './store.js';

const accountSchema = z.object({
  account_email: z.string().email(),
  company_name: z.string().min(1),
  plan: z.enum(['starter', 'pro', 'scale']).default('pro')
});

const checkoutSchema = z.object({
  account_id: z.string().min(1),
  plan: z.enum(['starter', 'pro', 'scale']).default('pro'),
  seats: z.coerce.number().int().min(1).max(500)
});

function dollars(cents: number) {
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character] ?? character);
}

function renderDashboard() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>SaaS Billing Dashboard</title>
  <style>
    :root { color-scheme: light; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #eef2ff; color: #172033; }
    body { margin: 0; min-height: 100vh; background: radial-gradient(circle at top left, #dbeafe 0, transparent 32rem), linear-gradient(135deg, #f8fafc 0%, #eef2ff 100%); }
    main { max-width: 1180px; margin: 0 auto; padding: 34px 20px 56px; }
    header { display: grid; grid-template-columns: 1.4fr .8fr; gap: 22px; align-items: stretch; margin-bottom: 22px; }
    .hero, .card { background: rgba(255,255,255,.88); border: 1px solid rgba(148,163,184,.35); border-radius: 26px; box-shadow: 0 24px 70px rgba(30,41,59,.12); }
    .hero { padding: 30px; }
    .eyebrow { color: #4f46e5; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; font-size: 12px; }
    h1 { margin: 8px 0 10px; font-size: clamp(34px, 6vw, 58px); line-height: .95; color: #111827; }
    h2 { margin: 0 0 14px; color: #111827; }
    p { color: #475569; line-height: 1.55; }
    .grid { display: grid; grid-template-columns: repeat(12, 1fr); gap: 18px; }
    .card { padding: 22px; }
    .span-4 { grid-column: span 4; } .span-5 { grid-column: span 5; } .span-7 { grid-column: span 7; } .span-12 { grid-column: span 12; }
    label { display: block; font-size: 13px; font-weight: 800; color: #334155; margin: 12px 0 6px; }
    input, select { width: 100%; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 14px; padding: 12px 13px; font: inherit; background: #fff; }
    button { border: 0; border-radius: 14px; padding: 12px 14px; font-weight: 900; cursor: pointer; background: #4f46e5; color: #fff; box-shadow: 0 10px 22px rgba(79,70,229,.24); }
    button.secondary { background: #0f172a; } button.ghost { background: #e2e8f0; color: #0f172a; box-shadow: none; }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px; }
    .plans { display: grid; gap: 12px; }
    .plan { border: 1px solid #dbe2ef; border-radius: 18px; padding: 16px; background: #f8fafc; }
    .plan strong { font-size: 22px; color: #111827; }
    .metric-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
    .metric { padding: 16px; border-radius: 18px; background: linear-gradient(180deg, #eef2ff, #fff); border: 1px solid #dbeafe; }
    .metric b { display: block; font-size: 28px; color: #312e81; }
    table { width: 100%; border-collapse: collapse; overflow: hidden; border-radius: 16px; }
    th, td { text-align: left; border-bottom: 1px solid #e2e8f0; padding: 12px 10px; font-size: 14px; vertical-align: top; }
    th { color: #475569; background: #f8fafc; }
    .status-pill { display: inline-flex; padding: 5px 10px; border-radius: 999px; background: #dcfce7; color: #166534; font-weight: 900; font-size: 12px; }
    .log { min-height: 42px; border-radius: 16px; background: #0f172a; color: #dbeafe; padding: 14px; overflow: auto; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; }
    @media (max-width: 850px) { header, .grid, .metric-grid { display: block; } .card, .hero { margin-bottom: 16px; } }
  </style>
</head>
<body>
<main>
  <header>
    <section class="hero">
      <div class="eyebrow">Canary revenue operations</div>
      <h1>SaaS Billing Dashboard</h1>
      <p>The first screen is the operational dashboard: create an account, prepare checkout, refresh persisted status, inspect invoice-like events, and monitor subscription metrics.</p>
      <div class="actions">
        <button onclick="createAccount()">Create Account / Start Plan</button>
        <button class="secondary" onclick="startCheckout()">Checkout / Payment</button>
        <button class="ghost" onclick="loadStatus()">Refresh / Status</button>
      </div>
    </section>
    <aside class="card">
      <h2>Pricing / Account Setup</h2>
      <div class="plans">
        <div class="plan"><strong>Starter</strong><p>$29/mo for early teams</p></div>
        <div class="plan"><strong>Pro</strong><p>$99/mo per seat bundle, payment-ready for canary journey</p></div>
        <div class="plan"><strong>Scale</strong><p>$249/mo for billing-admin workflows</p></div>
      </div>
    </aside>
  </header>

  <section class="grid">
    <div class="card span-5">
      <h2>Create Account / Start Plan</h2>
      <label for="account_email">Account email</label><input id="account_email" value="billing@example.com" />
      <label for="company_name">Company name</label><input id="company_name" value="Billing Canary Inc" />
      <label for="plan">Plan</label><select id="plan"><option>starter</option><option selected>pro</option><option>scale</option></select>
      <div class="actions"><button onclick="createAccount()">Create account</button></div>
    </div>
    <div class="card span-7">
      <h2>Checkout / Payment</h2>
      <label for="account_id">Account ID</label><input id="account_id" placeholder="Create an account first" />
      <label for="checkout_plan">Checkout plan</label><select id="checkout_plan"><option>starter</option><option selected>pro</option><option>scale</option></select>
      <label for="seats">Seats</label><input id="seats" type="number" min="1" value="5" />
      <div class="actions"><button class="secondary" onclick="startCheckout()">Prepare payment-ready checkout</button><button class="ghost" onclick="adminMarkReviewed()">Billing Admin Actions</button></div>
    </div>
    <div class="card span-12">
      <h2>Dashboard Metrics</h2>
      <div class="metric-grid" id="metrics"></div>
    </div>
    <div class="card span-5">
      <h2>Billing Status</h2>
      <div id="accounts">Loading billing status...</div>
    </div>
    <div class="card span-7">
      <h2>Billing Events</h2>
      <div id="events">Loading billing events...</div>
    </div>
    <div class="card span-12">
      <h2>Billing Admin Actions</h2>
      <div class="actions"><button class="ghost" onclick="loadStatus()">Refresh / Status</button><button class="ghost" onclick="adminMarkReviewed()">Record admin review locally</button></div>
      <pre class="log" id="log">Ready.</pre>
    </div>
  </section>
</main>
<script>
  const log = (message) => { document.getElementById('log').textContent = typeof message === 'string' ? message : JSON.stringify(message, null, 2); };
  const esc = (value) => String(value ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  async function createAccount() {
    const response = await fetch('/api/canary-billing-accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account_email: account_email.value, company_name: company_name.value, plan: plan.value }) });
    const data = await response.json();
    if (!response.ok) { log(data); return; }
    account_id.value = data.account.account_id;
    log(data);
    await loadStatus();
  }
  async function startCheckout() {
    const response = await fetch('/api/canary-checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account_id: account_id.value, plan: checkout_plan.value, seats: Number(seats.value) }) });
    const data = await response.json();
    log(data);
    await loadStatus();
  }
  async function loadStatus() {
    const response = await fetch('/api/canary-billing-status');
    const data = await response.json();
    document.getElementById('metrics').innerHTML = [
      ['Accounts', data.metrics.total_accounts], ['Payment-ready', data.metrics.active_checkouts], ['Events', data.metrics.total_events], ['MRR', '$' + Math.round(data.metrics.monthly_recurring_revenue_cents / 100).toLocaleString()]
    ].map(([label, value]) => '<div class="metric"><b>' + value + '</b><span>' + label + '</span></div>').join('');
    document.getElementById('accounts').innerHTML = data.accounts.length ? '<table><thead><tr><th>Company</th><th>Plan</th><th>Status</th><th>Seats</th></tr></thead><tbody>' + data.accounts.map(a => '<tr><td>' + esc(a.company_name) + '<br><small>' + esc(a.account_email) + '</small></td><td>' + esc(a.plan) + '</td><td><span class="status-pill">' + esc(a.billing_status) + '</span></td><td>' + esc(a.seats) + '</td></tr>').join('') + '</tbody></table>' : 'No accounts yet.';
    document.getElementById('events').innerHTML = data.events.length ? '<table><thead><tr><th>Event</th><th>Description</th><th>Amount</th></tr></thead><tbody>' + data.events.map(e => '<tr><td>' + esc(e.event_type) + '</td><td>' + esc(e.description) + '</td><td>$' + Math.round(e.amount_cents / 100).toLocaleString() + '</td></tr>').join('') + '</tbody></table>' : 'No billing events yet.';
    log(data);
  }
  function adminMarkReviewed() { log('Billing admin reviewed status at ' + new Date().toISOString()); }
  loadStatus();
</script>
</body>
</html>`;
}

export function createApp(store: BillingStore) {
  const app = express();
  app.use(express.json());

  app.get('/', (_request, response) => {
    response.type('html').send(renderDashboard());
  });

  app.get('/api/health', async (_request, response, next) => {
    try {
      await store.init();
      response.json({ ok: true, service: 'saas-billing-dashboard-canary', storage: process.env.DATABASE_URL ? 'postgres' : 'memory' });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/canary-billing-accounts', async (request, response, next) => {
    try {
      const input = accountSchema.parse(request.body);
      const account = await store.createAccount(input);
      response.status(201).json({ account });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/canary-checkout', async (request, response, next) => {
    try {
      const input = checkoutSchema.parse(request.body);
      const { account, event } = await store.startCheckout(input);
      response.json({ checkout: { account_id: account.account_id, plan: account.plan, seats: account.seats, checkout_status: account.checkout_status }, account, event });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/canary-billing-status', async (_request, response, next) => {
    try {
      const status = await store.getStatus();
      response.json(status);
    } catch (error) {
      next(error);
    }
  });

  app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
    if (error instanceof z.ZodError) {
      response.status(400).json({ error: 'Invalid request', issues: error.issues });
      return;
    }
    const statusCode = typeof error === 'object' && error !== null && 'statusCode' in error ? Number((error as { statusCode: unknown }).statusCode) : 500;
    response.status(Number.isInteger(statusCode) ? statusCode : 500).json({ error: error instanceof Error ? error.message : 'Unexpected error' });
  });

  return app;
}

export const __dashboardHelpers = { dollars, escapeHtml };
