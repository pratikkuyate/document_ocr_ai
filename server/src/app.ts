import express, { type Express, type Router } from 'express';
import { errorHandler, notFoundHandler } from './errors';
import { healthRouter } from './routes/health';

export function createApp(routers: Router[] = [healthRouter()]): Express {
  const app = express();
  app.disable('x-powered-by');
  for (const router of routers) app.use('/api', router);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
