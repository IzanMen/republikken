import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  eventCapacity,
  eventFormats,
  eventServices,
  eventTypes,
  quoteLimits,
} from '../src/data/quote.mjs';
import { createGmailSender } from './gmail.mjs';

const maxBodyBytes = 32 * 1024;
const attemptWindow = 10 * 60 * 1000;
const maxAttempts = 6;
const maxEntries = 2000;
const formText = (key) => z.string().trim().max(quoteLimits[key]);
const madridDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const quoteSchema = z
  .object({
    tipo: z.enum(eventTypes),
    fecha: z.union([z.literal(''), z.iso.date()]),
    asistentes: z
      .string()
      .regex(/^[1-9]\d?$/)
      .transform(Number),
    formato: z.enum(Object.values(eventFormats)),
    horario: formText('horario'),
    servicios: z.array(z.enum(eventServices)).max(eventServices.length),
    detalles: formText('detalles'),
    nombre: formText('nombre').min(1),
    empresa: formText('empresa'),
    email: formText('email').pipe(z.email()),
    telefono: formText('telefono'),
    privacidad: z.literal('on'),
    marketing: z.enum(['', 'Sí']),
  })
  .refine(
    ({ asistentes, formato }) =>
      asistentes <=
      (formato === eventFormats.tables ? eventCapacity.tables : eventCapacity.auditorium),
  );

function json(status, body, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

async function readForm(request) {
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  if (reader) {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxBodyBytes) {
          void reader.cancel().catch(() => {});
          return null;
        }
        text += decoder.decode(value, { stream: true });
      }
    } finally {
      reader.releaseLock();
    }
  }
  return new URLSearchParams(text + decoder.decode());
}

export function createFormsHandler({ env = process.env, send = createGmailSender(env) } = {}) {
  const attempts = new Map();
  const submissions = new Map();

  return async function handleForms(request, ip) {
    if (request.method !== 'POST') return json(405, { ok: false }, { Allow: 'POST' });
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin) return json(403, { ok: false });
    const type = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
    if (type !== 'application/x-www-form-urlencoded') {
      return json(415, { ok: false });
    }
    if (Number(request.headers.get('content-length')) > maxBodyBytes)
      return json(413, { ok: false });

    try {
      const form = await readForm(request);
      if (!form) return json(413, { ok: false });
      if (form.get('_gotcha')) return json(400, { ok: false });
      const fields = Object.fromEntries(
        Object.keys(quoteSchema.shape).map((key) => [key, form.get(key) ?? '']),
      );
      fields.servicios = [...new Set(form.getAll('servicios'))];
      const quote = quoteSchema.safeParse(fields);
      if (
        !quote.success ||
        (quote.data.fecha && quote.data.fecha < madridDate.format(new Date()))
      ) {
        return json(400, { ok: false });
      }

      const key = request.headers.get('idempotency-key');
      if (key && !z.uuid().safeParse(key).success) return json(400, { ok: false });
      const now = Date.now();
      for (const [id, entry] of submissions) if (entry.expires <= now) submissions.delete(id);
      for (const [address, entry] of attempts) if (entry.expires <= now) attempts.delete(address);

      const hash = key && createHash('sha256').update(JSON.stringify(quote.data)).digest('hex');
      const existing = key && submissions.get(key);
      if (existing) {
        if (existing.hash !== hash) return json(409, { ok: false });
        await existing.result;
        return json(200, { ok: true });
      }

      const address = ip || 'unknown';
      const current = attempts.get(address) || { count: 0, expires: now + attemptWindow };
      if (
        current.count >= maxAttempts ||
        attempts.size >= maxEntries ||
        submissions.size >= maxEntries
      ) {
        return json(
          429,
          { ok: false },
          { 'Retry-After': String(Math.ceil((current.expires - now) / 1000)) },
        );
      }
      current.count += 1;
      attempts.set(address, current);

      const result = send(quote.data);
      if (key) submissions.set(key, { hash, result, expires: now + attemptWindow });
      try {
        await result;
      } catch (error) {
        if (key) submissions.delete(key);
        throw error;
      }
      return json(200, { ok: true });
    } catch (error) {
      if (error?.code === 'GMAIL_UNAVAILABLE') return json(503, { ok: false });
      console.error('Quote submission could not be confirmed by Gmail.');
      return json(502, { ok: false });
    }
  };
}

export const handleForms = createFormsHandler();
