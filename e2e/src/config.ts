export const API_PORT = process.env.E2E_API_PORT ?? '3101';
export const WEB_PORT = process.env.E2E_WEB_PORT ?? '5273';
export const BASE_URL = process.env.E2E_BASE_URL ?? `https://localhost:${WEB_PORT}`;
export const API_URL = process.env.E2E_API_URL ?? `http://localhost:${API_PORT}`;
export const DEFAULT_WAIT_MS = 15000;
