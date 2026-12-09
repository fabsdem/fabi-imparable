import { timingSafeEqual } from 'node:crypto';

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Acepta el secreto como Bearer, como cabecera x-webhook-secret o como ?secret= en la URL. */
export function hasSecret(req: Request, secret: string): boolean {
  const auth = req.headers.get('authorization') ?? '';
  const candidates = [
    auth.startsWith('Bearer ') ? auth.slice(7) : '',
    req.headers.get('x-webhook-secret') ?? '',
    new URL(req.url).searchParams.get('secret') ?? '',
  ];
  return candidates.some((c) => c && safeEqual(c, secret));
}
