import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { loadConfig } from './config';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const config = loadConfig(process.env);

// The app has no login, so it only accepts connections from this computer.
const server = createApp().listen(config.port, '127.0.0.1', (error) => {
  if (error) {
    console.error(`Could not start the server on port ${config.port}: ${error.message}`);
    process.exit(1);
  }
  console.log(`Server listening on http://127.0.0.1:${config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
