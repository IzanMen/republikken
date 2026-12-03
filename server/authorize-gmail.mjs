import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';

const port = 53682;
const redirectUri = `http://127.0.0.1:${port}/oauth2callback`;
const outputFile = '.env.gmail';
const env = process.env;
const sender = env.GMAIL_SENDER?.trim();
const account = env.GMAIL_AUTH_ACCOUNT?.trim() || sender;
const recipient = env.FORM_RECIPIENT?.trim() || 'contacto@republikkenmao.com';
const mailbox = z.email();

if (![sender, account, recipient].every((address) => mailbox.safeParse(address).success)) {
  console.error('Define GMAIL_SENDER con la cuenta de envío de Republikken.');
  process.exit(1);
}
if (existsSync(outputFile)) {
  console.error(`${outputFile} ya existe. Guárdalo aparte si quieres volver a autorizar Gmail.`);
  process.exit(1);
}

let client;
if (env.GOOGLE_OAUTH_CLIENT_FILE) {
  try {
    const config = JSON.parse(await readFile(env.GOOGLE_OAUTH_CLIENT_FILE, 'utf8'));
    client = config.installed || config.web;
  } catch {
    console.error('No se pudo leer el JSON del cliente OAuth de Google.');
    process.exit(1);
  }
}
const clientId = env.GMAIL_CLIENT_ID || client?.client_id;
const clientSecret = env.GMAIL_CLIENT_SECRET || client?.client_secret;
if (!clientId || !clientSecret) {
  console.error('Indica GOOGLE_OAUTH_CLIENT_FILE o define GMAIL_CLIENT_ID y GMAIL_CLIENT_SECRET.');
  process.exit(1);
}

const oauth = new OAuth2Client({ clientId, clientSecret, redirectUri });
const state = randomBytes(24).toString('base64url');
const { codeVerifier, codeChallenge } = await oauth.generateCodeVerifierAsync();
const url = oauth.generateAuthUrl({
  access_type: 'offline',
  prompt: 'consent select_account',
  scope: ['https://www.googleapis.com/auth/gmail.send', 'openid', 'email'],
  login_hint: account,
  state,
  code_challenge_method: 'S256',
  code_challenge: codeChallenge,
});

function respond(response, status, message) {
  response.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(message);
}

const server = createServer(async (request, response) => {
  const callback = new URL(request.url, redirectUri);
  if (request.method !== 'GET' || callback.pathname !== '/oauth2callback') {
    return respond(response, 404, 'Ruta desconocida.');
  }
  if (callback.searchParams.get('state') !== state) {
    return respond(response, 400, 'La solicitud de autorización no coincide.');
  }

  let failureMessage = 'No se pudo completar la autorización de Gmail.';
  try {
    const code = callback.searchParams.get('code');
    if (!code) throw new Error('Missing authorization code');
    const { tokens } = await oauth.getToken({ code, codeVerifier });
    if (!tokens.refresh_token || !tokens.id_token) throw new Error('Missing OAuth tokens');
    const ticket = await oauth.verifyIdToken({ idToken: tokens.id_token, audience: clientId });
    const identity = ticket.getPayload();
    if (!identity?.email_verified || identity.email?.toLowerCase() !== account.toLowerCase()) {
      failureMessage = 'La cuenta autorizada no coincide con la cuenta configurada.';
      throw new Error('Account mismatch');
    }

    failureMessage = `No se pudieron guardar las credenciales en ${outputFile}.`;
    const config = {
      GMAIL_CLIENT_ID: clientId,
      GMAIL_CLIENT_SECRET: clientSecret,
      GMAIL_REFRESH_TOKEN: tokens.refresh_token,
      GMAIL_SENDER: sender,
      FORM_RECIPIENT: recipient,
    };
    const contents = Object.entries(config).map(
      ([key, value]) => `${key}=${JSON.stringify(value)}`,
    );
    await writeFile(outputFile, `${contents.join('\n')}\n`, { mode: 0o600, flag: 'wx' });
    respond(response, 200, 'Gmail autorizado. Ya puedes cerrar esta pestaña.');
    console.log(`Credenciales guardadas en ${outputFile} con permisos privados.`);
  } catch {
    respond(response, 400, failureMessage);
    console.error(failureMessage);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});

server.on('error', () => {
  console.error(`No se pudo abrir el puerto local ${port} para recibir la autorización.`);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Abre esta URL y autoriza Gmail con la cuenta ${account}.\n\n${url}\n`);
});
