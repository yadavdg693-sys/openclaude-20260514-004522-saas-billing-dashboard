import 'dotenv/config';
import { createApp } from './app.js';
import { createStoreFromEnv } from './store.js';

const port = Number(process.env.PORT ?? 3000);
const store = createStoreFromEnv();

await store.init();

const server = createApp(store).listen(port, () => {
  console.log(`SaaS billing dashboard listening on port ${port}`);
});

async function shutdown() {
  server.close(async () => {
    await store.close?.();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
