import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { OAuth2Client } from 'google-auth-library';
import nodemailer from 'nodemailer';
import { createFormsHandler } from '../server/forms.mjs';

const origin = 'https://www.republikkenmao.com';
const validFields = {
  tipo: 'Formación o taller',
  asistentes: '12',
  formato: 'Taller con mesas',
  nombre: 'Prueba local',
  email: 'visitante@example.com',
  privacidad: 'on',
};

function request(fields = {}, headers = {}) {
  const body = new URLSearchParams({ ...validFields, ...fields });
  body.append('servicios', 'Catering');
  body.append('servicios', 'Sala contigua');
  return new Request(`${origin}/api/forms`, {
    method: 'POST',
    headers: { Origin: origin, ...headers },
    body,
  });
}

test('Gmail receives the fixed recipient and Reply-To from the validated form', async (t) => {
  const gmailRequest = t.mock.method(OAuth2Client.prototype, 'request', async (options) => {
    assert.equal(options.url, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    assert.equal(options.method, 'POST');
    const mime = Buffer.from(options.data.raw, 'base64url').toString();
    assert.match(mime, /^From: .*<republikken@example.com>/m);
    assert.match(mime, /^To: contacto@republikkenmao.com/m);
    assert.match(mime, /^Reply-To: visitante@example.com/m);
    assert.match(mime, /Servicios: Catering, Sala contigua/);
    return { data: { id: 'gmail-confirmed' } };
  });
  const handle = createFormsHandler({
    env: {
      GMAIL_CLIENT_ID: 'test-client',
      GMAIL_CLIENT_SECRET: 'test-secret',
      GMAIL_REFRESH_TOKEN: 'test-refresh',
      GMAIL_SENDER: 'republikken@example.com',
    },
  });
  const response = await handle(request({ to: 'otro@example.com' }), '192.0.2.1');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(gmailRequest.mock.callCount(), 1);
});

test('Gmail SMTP sends the same email with an app password and required TLS', async (t) => {
  const sendMail = t.mock.fn(async ({ envelope, raw }) => {
    assert.deepEqual(envelope, {
      from: 'republikken@example.com',
      to: 'contacto@republikkenmao.com',
    });
    assert.match(raw.toString(), /^Reply-To: visitante@example.com/m);
    return { accepted: ['contacto@republikkenmao.com'] };
  });
  t.mock.method(nodemailer, 'createTransport', (options) => {
    assert.equal(options.host, 'smtp.gmail.com');
    assert.equal(options.port, 587);
    assert.equal(options.requireTLS, true);
    assert.equal(options.auth.pass, 'abcdefghijklmnop');
    return { sendMail };
  });
  const handle = createFormsHandler({
    env: { GMAIL_SENDER: 'republikken@example.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' },
  });
  assert.equal((await handle(request())).status, 200);
  assert.equal(sendMail.mock.callCount(), 1);
});

test('The endpoint rejects invalid input, spam and other origins before sending', async (t) => {
  const send = t.mock.fn();
  const handle = createFormsHandler({ send });
  for (const fields of [
    { email: 'visitante@example.com\r\nBcc: spam@example.com' },
    { asistentes: '25' },
    { formato: 'otro' },
    { fecha: '2000-02-01' },
    { fecha: '2035-02-31' },
    { privacidad: '' },
    { detalles: 'x'.repeat(2001) },
    { _gotcha: 'spam' },
  ]) {
    assert.equal((await handle(request(fields))).status, 400);
  }
  assert.equal((await handle(request({}, { Origin: 'https://otro.example' }))).status, 403);
  assert.equal((await handle(request({ detalles: 'x'.repeat(33 * 1024) }))).status, 413);
  assert.equal((await handle(new Request(origin))).status, 405);
  assert.equal(send.mock.callCount(), 0);
});

test('A concurrent retry with the same id only sends one email', async (t) => {
  let release;
  const send = t.mock.fn(() => new Promise((resolve) => (release = resolve)));
  const handle = createFormsHandler({ send });
  const headers = { 'Idempotency-Key': randomUUID() };
  const first = handle(request({}, headers));
  const second = handle(request({}, headers));
  while (!release) await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await handle(request({ asistentes: '13' }, headers))).status, 409);
  release();
  assert.equal((await first).status, 200);
  assert.equal((await second).status, 200);
  assert.equal((await handle(request({}, headers))).status, 200);
  assert.equal(send.mock.callCount(), 1);
});

test('Unavailable Gmail and the per-address limit return errors', async (t) => {
  const unconfigured = createFormsHandler({ env: {} });
  assert.equal((await unconfigured(request())).status, 503);
  const send = t.mock.fn(async () => {});
  const handle = createFormsHandler({ send });
  for (let count = 0; count < 6; count += 1) {
    assert.equal((await handle(request(), '192.0.2.1')).status, 200);
  }
  const blocked = await handle(request(), '192.0.2.1');
  assert.equal(blocked.status, 429);
  assert(Number(blocked.headers.get('Retry-After')) > 0);
  assert.equal((await handle(request(), '192.0.2.2')).status, 200);
  assert.equal(send.mock.callCount(), 7);
});
