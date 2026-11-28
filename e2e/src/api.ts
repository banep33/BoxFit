import { API_URL } from './config.js';

export async function resetDemoData(): Promise<void> {
  const res = await fetch(`${API_URL}/api/demo/reset`, { method: 'POST' });
  if (!res.ok) throw new Error(`reset failed: ${res.status}`);
}
