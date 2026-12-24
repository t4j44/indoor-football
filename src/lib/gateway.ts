// SSLCommerz hosted checkout (bKash, Nagad, Rocket, cards). Active only when the store keys are set.
import { env } from './env';
import { AppError, type Booking } from './engine';

const base = () => env('SSLCZ_BASE_URL') || (env('SSLCZ_MODE') === 'live' ? 'https://securepay.sslcommerz.com' : 'https://sandbox.sslcommerz.com');
export const gatewayLive = () => env('SSLCZ_MODE') === 'live';
export interface Paid { paymentId: string; trx: string; amount: number; risky: boolean }
export const gatewayOn = () => !!(env('SSLCZ_STORE_ID') && env('SSLCZ_STORE_PASSWORD'));

export async function createCheckout(b: Booking, paymentId: string, site: string, en: boolean) {
  const back = `${site}/api/pay/return${en ? '?l=en' : ''}`;
  const form = new URLSearchParams({
    store_id: env('SSLCZ_STORE_ID'), store_passwd: env('SSLCZ_STORE_PASSWORD'),
    total_amount: String(b.pay_now), currency: 'BDT', tran_id: paymentId,
    success_url: back, fail_url: back, cancel_url: back, ipn_url: `${site}/api/pay/ipn`,
    cus_name: b.name, cus_email: `booking@${new URL(site).hostname}`, cus_phone: b.phone, cus_add1: 'Bangladesh', cus_city: 'Bangladesh', cus_country: 'Bangladesh',
    shipping_method: 'NO', product_name: `Turf booking ${b.code}`, product_category: 'Sports', product_profile: 'non-physical-goods',
  });
  const res = await fetch(`${base()}/gwprocess/v4/api.php`, { method: 'POST', body: form, signal: AbortSignal.timeout(15000) }).then((r) => r.json()).catch(() => null);
  if (res?.status !== 'SUCCESS' || !/^https?:\/\//.test(res.GatewayPageURL ?? ''))
    throw new AppError('gateway', 'পেমেন্ট পেজ খোলা যায়নি। আবার চেষ্টা করুন।', 502);
  return res.GatewayPageURL as string;
}

/** The posted form proves nothing, so ask the gateway directly whether this payment is real. */
export async function verifyPayment(valId: string): Promise<Paid | null> {
  const q = new URLSearchParams({ val_id: valId, store_id: env('SSLCZ_STORE_ID'), store_passwd: env('SSLCZ_STORE_PASSWORD'), format: 'json' });
  const r = await fetch(`${base()}/validator/api/validationserverAPI.php?${q}`, { signal: AbortSignal.timeout(15000) }).then((r) => r.json()).catch(() => null);
  if (!r || (r.status !== 'VALID' && r.status !== 'VALIDATED') || (r.currency_type ?? r.currency) !== 'BDT') return null;
  return { paymentId: String(r.tran_id), trx: String(r.bank_tran_id || valId), amount: Math.floor(Number(r.amount)), risky: String(r.risk_level) === '1' };
}
/** For a customer who paid but whose confirmation never reached us: asks the gateway about that attempt. */
export async function findPayment(paymentId: string) {
  const q = new URLSearchParams({ tran_id: paymentId, store_id: env('SSLCZ_STORE_ID'), store_passwd: env('SSLCZ_STORE_PASSWORD'), format: 'json' });
  const r = await fetch(`${base()}/validator/api/merchantTransIDvalidationAPI.php?${q}`, { signal: AbortSignal.timeout(15000) }).then((r) => r.json()).catch(() => null);
  const hit = Array.isArray(r?.element) ? r.element.find((x: any) => x?.status === 'VALID' || x?.status === 'VALIDATED') : null;
  const paid = hit?.val_id ? await verifyPayment(String(hit.val_id)) : null;
  return paid?.paymentId === paymentId ? paid : null;
}
