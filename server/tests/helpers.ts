import request from 'supertest';
import { app } from '../src/app.js';

export const API_KEY = 'test-key';

/** Authenticated client for state-changing requests. */
export const api = {
  get: (url: string) => request(app).get(url),
  post: (url: string) => request(app).post(url).set('x-api-key', API_KEY),
  put: (url: string) => request(app).put(url).set('x-api-key', API_KEY),
  delete: (url: string) => request(app).delete(url).set('x-api-key', API_KEY)
};

/** Client without credentials, for access-control assertions. */
export const anonymous = () => request(app);
