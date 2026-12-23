export class ApiError extends Error { constructor(public code: string, message: string, public data: any = {}) { super(message); } }
export async function api<T = any>(url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw new ApiError('offline', 'ইন্টারনেট সংযোগ নেই। সংযোগ দেখে আবার চেষ্টা করুন।'); }
  const data = await res.json().catch(() => ({ error: 'server', message: 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।' }));
  if (!res.ok) throw new ApiError(data.error, data.message, data);
  return data;
}
/** Runs while the tab is visible, and at once when the customer comes back to it. */
export function poll(fn: () => void, ms: number) {
  const tick = () => { if (!document.hidden) fn(); };
  const id = setInterval(tick, ms);
  document.addEventListener('visibilitychange', tick);
  return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
}
