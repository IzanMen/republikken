import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import ts from 'typescript';
const source = await readFile('src/scripts/site.ts', 'utf8');
const script = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const results = [];
async function create(route = '/', search = '', configure = () => {}) {
  const file = route === '/' ? 'dist/index.html' : `dist${route}/index.html`;
  const dom = new JSDOM(await readFile(file, 'utf8'), {
    url: `https://www.republikkenmao.com${route}${search}`,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: new VirtualConsole(),
  });
  const { window: w } = dom;
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  w.IntersectionObserver = class {
    observe() {}
    disconnect() {}
  };
  const calls = [];
  w.fetch = async (...args) => {
    calls.push(args);
    return { ok: true, json: async () => ({ ok: true }) };
  };
  configure(w);
  w.eval(script);
  const doc = w.document;
  const fill = (selector, value) => {
    const el = doc.querySelector(selector);
    assert(el, selector);
    el.value = String(value);
    el.dispatchEvent(new w.Event('input', { bubbles: true }));
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
    return el;
  };
  const click = (selector) => {
    const el = doc.querySelector(selector);
    assert(el, selector);
    el.click();
    return el;
  };
  const submit = async (channel = 'email') => {
    doc.querySelector('form').dispatchEvent(
      new w.SubmitEvent('submit', {
        bubbles: true,
        cancelable: true,
        submitter: doc.querySelector(`button[type=submit][value=${channel}]`),
      }),
    );
    await new Promise((r) => setTimeout(r, 5));
  };
  return { dom, w, doc, calls, fill, click, submit };
}
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, pass: true });
    console.log(`PASS ${name}`);
  } catch (e) {
    results.push({ name, pass: false, error: e.message });
    console.error(`FAIL ${name}: ${e.message}`);
  }
}
await test('Header groups mark the current page and Escape returns focus in order', async () => {
  const t = await create('/nuestra-historia');
  const b = t.click('.menu-toggle');
  const nav = t.doc.getElementById(b.getAttribute('aria-controls'));
  const current = nav.querySelector('a[aria-current=page]');
  assert.equal(current.getAttribute('href'), '/nuestra-historia');
  const group = current.closest('details');
  const summary = group.querySelector('summary');
  assert(summary.classList.contains('is-current-section'));
  assert.equal(b.getAttribute('aria-expanded'), 'true');
  group.open = true;
  current.focus();
  t.doc.dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(group.open, false);
  assert.equal(t.doc.activeElement, summary);
  assert.equal(b.getAttribute('aria-expanded'), 'true');
  t.doc.dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(b.getAttribute('aria-expanded'), 'false');
  assert.equal(t.doc.activeElement, b);
  t.dom.window.close();
});
await test('Calculator updates cost, saving and rejects invalid hours', async () => {
  const t = await create('/profesionales');
  t.fill('#calc-hours', 20);
  t.fill('#calc-alternative', 500);
  assert.match(t.doc.querySelector('[data-calc-total]').textContent, /240/);
  assert.match(t.doc.querySelector('[data-calc-comparison]').textContent, /260.*menos/);
  t.fill('#calc-alternative', 100);
  assert.match(t.doc.querySelector('[data-calc-comparison]').textContent, /140.*más/);
  t.fill('#calc-hours', -1);
  assert.equal(t.doc.querySelector('[data-calc-total]').textContent, '—');
  t.fill('#calc-hours', 1.5);
  assert.equal(t.doc.querySelector('[data-calc-total]').textContent, '—');
  t.dom.window.close();
});
await test('Booking respects deep link and updates outgoing resource and WhatsApp', async () => {
  const t = await create('/reservar', '?espacio=fitness');
  const marketing = t.doc.querySelector('#booking-marketing');
  assert(marketing);
  assert.equal(marketing.checked, false);
  assert.equal(marketing.required, false);
  assert.match(t.doc.querySelector('[data-booking-name]').textContent, /fitness/);
  assert.match(t.doc.querySelector('[data-booking-price]').textContent, /15/);
  assert.match(
    decodeURIComponent(t.doc.querySelector('[data-booking-whatsapp]').href),
    /yoga, pilates y fitness/,
  );
  assert.equal(t.doc.querySelector('[data-booking-link]').dataset.space, 'fitness');
  assert.match(t.doc.querySelector('[data-booking-link]').href, /cobot\.me\/book\/[^/]+\/[^/?]+/);
  marketing.click();
  assert.match(
    decodeURIComponent(t.doc.querySelector('[data-booking-whatsapp]').href),
    /Quiero recibir novedades y promociones/,
  );
  t.click('input[value=eventos]');
  assert.equal(t.doc.querySelector('[data-booking-name]').textContent, 'Sala de eventos');
  assert.match(t.doc.querySelector('[data-booking-address]').textContent, /Doctor Camps/);
  assert.match(t.doc.querySelector('[data-booking-hint]').textContent, /disponibilidad/);
  t.click('input[value=miranda]');
  assert.equal(
    t.doc.querySelector('[data-booking-name]').textContent,
    'Despachos de Plaza Miranda',
  );
  assert.equal(
    t.doc.querySelector('[data-booking-link]').href,
    'https://republikken-mao.cobot.me/book',
  );
  assert.match(t.doc.querySelector('[data-booking-hint]').textContent, /Plaza Miranda/);
  assert.equal(t.doc.querySelector('[data-booking-address]').textContent, 'Plaza Miranda, 14');
  assert.match(t.doc.querySelector('[data-booking-price]').textContent, /Cobot/);
  t.dom.window.close();
});
await test('Unknown booking space safely falls back to the private office', async () => {
  const t = await create('/reservar', '?espacio=desconocido');
  assert.equal(t.doc.querySelector('[data-booking-name]').textContent, 'Despacho privado');
  t.dom.window.close();
});
await test('Space booking buttons open the matching Cobot resource', async () => {
  const booking = await create('/reservar');
  const resourceUrls = new Map(
    ['despacho', 'eventos', 'fitness'].map((id) => {
      const { cobot } = booking.doc.querySelector(`input[value="${id}"]`).dataset;
      assert.match(cobot, /^https:\/\/republikken-mao\.cobot\.me\/book\/[^/]+\/[^/?]+/);
      return [id, cobot];
    }),
  );
  assert.equal(new Set(resourceUrls.values()).size, resourceUrls.size);
  booking.dom.window.close();

  for (const [route, id] of [
    ['/profesionales', 'despacho'],
    ['/eventos-formaciones', 'eventos'],
    ['/reuniones-empresas', 'eventos'],
    ['/entrenadores-fitness', 'fitness'],
  ]) {
    const t = await create(route);
    for (const selector of [
      '.header-cta',
      '.header-mobile-action a',
      '.mobile-booking > .button',
      '.landing-hero a[data-track="reserve_click"]',
    ]) {
      const link = t.doc.querySelector(selector);
      assert.equal(link?.href, resourceUrls.get(id), `${route} ${selector}`);
      assert.equal(link.target, '_blank');
    }
    assert.equal(
      t.doc.querySelector('.closing-cta .button').getAttribute('href'),
      route === '/eventos-formaciones' ? '/presupuesto' : resourceUrls.get(id),
    );
    t.dom.window.close();
  }
  for (const route of ['/espacios', '/tarifas']) {
    const t = await create(route);
    const links = t.doc.querySelectorAll('main a[data-track="reserve_click"]');
    assert.equal(links.length, resourceUrls.size);
    for (const link of links) assert.equal(link.href, resourceUrls.get(link.dataset.space));
    t.dom.window.close();
  }
});
await test('Quote requires core fields and privacy without making a request', async () => {
  const t = await create('/presupuesto');
  const marketing = t.doc.querySelector('#marketing');
  assert(marketing);
  assert.equal(marketing.checked, false);
  assert.equal(marketing.required, false);
  await t.submit();
  assert(t.doc.querySelectorAll('[aria-invalid=true]').length >= 5);
  assert.equal(t.calls.length, 0);
  assert.equal(t.doc.querySelector('#form-status').hidden, true);
  assert.equal(t.doc.activeElement.id, 'event-type');
  t.dom.window.close();
});
function validForm(t) {
  t.fill('#event-type', 'Formación o taller');
  t.fill('#attendees', 20);
  t.fill('#format', 'Taller con mesas');
  t.fill('#name', 'Prueba local');
  t.fill('#email', 'prueba@example.com');
  t.click('#privacy');
}
await test('Quote checks workshop capacity and audience maximum', async () => {
  const t = await create('/presupuesto');
  validForm(t);
  t.fill('#attendees', 25);
  await t.submit();
  assert.match(t.doc.querySelector('#attendees-error').textContent, /24/);
  t.fill('#format', 'Auditorio');
  t.fill('#attendees', 71);
  await t.submit();
  assert.match(t.doc.querySelector('#attendees-error').textContent, /70/);
  t.dom.window.close();
});
await test('Quote rejects invalid email and past dates, and accepts Sunday', async () => {
  const t = await create('/presupuesto');
  validForm(t);
  t.fill('#email', 'invalid');
  const date = t.doc.querySelector('#event-date');
  const sunday = new Date(`${date.min}T12:00:00Z`);
  sunday.setUTCDate(sunday.getUTCDate() + ((7 - sunday.getUTCDay()) % 7));
  t.fill('#event-date', sunday.toISOString().slice(0, 10));
  await t.submit();
  assert.equal(t.doc.querySelector('#email').getAttribute('aria-invalid'), 'true');
  assert.equal(date.getAttribute('aria-invalid'), 'false');
  t.fill('#event-date', '2020-01-01');
  await t.submit();
  assert.equal(t.doc.querySelector('#event-date').getAttribute('aria-invalid'), 'true');
  t.dom.window.close();
});
await test('WhatsApp prepares its message without sending an email', async () => {
  const t = await create('/presupuesto');
  validForm(t);
  t.click('#marketing');
  t.fill('#details', 'Prueba local <script>alert(1)</script>');
  await t.submit('whatsapp');
  const status = t.doc.querySelector('#form-status');
  assert.equal(status.hidden, false);
  assert.match(status.textContent, /Todavía no se ha enviado/);
  const wa = status.querySelector('a[href^="https://wa.me/"]');
  assert.match(wa.href, /^https:\/\/wa.me\/34652505948\?text=/);
  assert.match(decodeURIComponent(wa.href), /prueba@example.com/);
  assert.match(decodeURIComponent(wa.href), /doy mi consentimiento/);
  assert.equal(status.querySelector('script'), null);
  assert.equal(t.calls.length, 0);
  t.dom.window.close();
});
await test('Quote email sends the fields to the Gmail endpoint and clears after confirmation', async () => {
  const t = await create('/presupuesto');
  validForm(t);
  await t.submit();
  const [[url, options]] = t.calls;
  assert.equal(url, '/api/forms');
  assert.equal(options.method, 'POST');
  assert.equal(options.body.get('email'), 'prueba@example.com');
  assert.equal(options.body.get('privacidad'), 'on');
  assert(options.headers['Idempotency-Key']);
  assert.match(t.doc.querySelector('#form-status').textContent, /Solicitud enviada por correo/);
  assert.equal(t.doc.querySelector('#name').value, '');
  t.dom.window.close();
});
await test('Honeypot blocks the outgoing request', async () => {
  const t = await create(
    '/presupuesto',
    '',
    (w) => (w.document.querySelector('form').dataset.endpoint = 'https://forms.example.test/quote'),
  );
  validForm(t);
  t.fill('#website', 'spam');
  await t.submit();
  assert.equal(t.calls.length, 0);
  t.dom.window.close();
});
await test('Configured form shows success only after HTTP confirmation', async () => {
  const t = await create(
    '/presupuesto',
    '',
    (w) => (w.document.querySelector('form').dataset.endpoint = 'https://forms.example.test/quote'),
  );
  validForm(t);
  await t.submit();
  assert.equal(t.calls.length, 1);
  assert.match(t.doc.querySelector('#form-status').textContent, /Solicitud enviada/);
  assert.equal(t.doc.querySelector('#name').value, '');
  t.dom.window.close();
});
await test('Form HTTP failure preserves entered data and shows recovery', async () => {
  const t = await create('/presupuesto', '', (w) => {
    w.document.querySelector('form').dataset.endpoint = 'https://forms.example.test/quote';
    w.fetch = async () => ({ ok: false });
  });
  validForm(t);
  await t.submit();
  assert.match(t.doc.querySelector('#form-status').textContent, /No hemos podido confirmar/);
  assert.equal(t.doc.querySelector('#name').value, 'Prueba local');
  assert.equal(t.doc.querySelector('button[type=submit]').disabled, false);
  const mail = new URL(t.doc.querySelector('#form-status a[href^="mailto:"]').href);
  assert.equal(mail.pathname, 'contacto@republikkenmao.com');
  assert.match(mail.searchParams.get('body'), /prueba@example.com/);
  assert(t.doc.querySelector('#form-status a[href^="https://wa.me/"]'));
  t.dom.window.close();
});
await test('Home, contact and Plaza Miranda load Google Maps only after cookie consent', async () => {
  for (const route of ['/', '/contacto', '/plaza-miranda']) {
    const t = await create(route);
    assert.equal(t.doc.querySelectorAll('iframe').length, 0);
    assert.match(t.doc.querySelector('.map-consent').textContent, /Acepta las cookies/);
    t.click('[data-consent=denied]');
    assert.equal(t.doc.querySelectorAll('iframe').length, 0);
    t.click('[data-cookie-settings]');
    t.click('[data-consent=granted]');
    assert.equal(t.doc.querySelectorAll('iframe').length, 1);
    assert.match(t.doc.querySelector('iframe').title, /Republikken|Plaza Miranda/);
    assert.match(t.doc.querySelector('iframe').src, /^https:\/\/maps\.google\.com\/maps\?/);
    t.dom.window.close();
  }
});
await test('Cookie banner also controls maps before Umami receives its identifier', async () => {
  const t = await create();
  assert.equal(t.doc.querySelector('#cookie-banner').hidden, false);
  assert.equal(t.doc.querySelectorAll('script[src^="https://"]').length, 0);
  t.click('[data-consent=denied]');
  assert.equal(t.doc.querySelectorAll('iframe').length, 0);
  t.dom.window.close();
});
await test('Configured Umami waits for consent; reject loads nothing', async () => {
  const t = await create(
    '/',
    '',
    (w) =>
      (w.document.querySelector('#analytics-config').textContent = JSON.stringify({
        provider: 'umami',
        websiteId: '94db1cb1-74f4-4a40-ad6c-962362670409',
        scriptUrl: 'https://cloud.umami.is/script.js',
      })),
  );
  assert.equal(t.doc.querySelector('#cookie-banner').hidden, false);
  assert.equal(t.doc.querySelectorAll('script[src^="https://"]').length, 0);
  t.click('[data-consent=denied]');
  assert.equal(t.doc.querySelectorAll('script[src^="https://"]').length, 0);
  t.click('[data-cookie-settings]');
  t.click('[data-consent=granted]');
  const tracker = t.doc.querySelector('script[src="https://cloud.umami.is/script.js"]');
  assert(tracker);
  assert.equal(tracker.dataset.websiteId, '94db1cb1-74f4-4a40-ad6c-962362670409');
  assert.equal(t.w.localStorage.getItem('republikken-consent-v1'), 'granted');
  t.click('[data-cookie-settings]');
  t.click('[data-consent=granted]');
  assert.equal(t.doc.querySelectorAll('script[src="https://cloud.umami.is/script.js"]').length, 1);
  t.dom.window.close();
});
await writeFile(
  'reports/interactions.json',
  JSON.stringify(
    {
      checkedAt: new Date().toISOString(),
      scope:
        'Isolated JSDOM integration checks with mocked network; no real message, booking, payment or external form submission.',
      results,
    },
    null,
    2,
  ),
);
console.log(`${results.filter((r) => r.pass).length}/${results.length} passed`);
if (results.some((r) => !r.pass)) process.exitCode = 1;
