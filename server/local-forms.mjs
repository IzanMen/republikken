import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { parseEnv } from 'node:util';
import { quoteEndpoint } from '../src/data/quote.mjs';
import { createFormsHandler } from './forms.mjs';

function readEnv(file) {
  return existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
}

export default function localForms() {
  return {
    name: 'republikken-forms',
    configureServer({ config, middlewares }) {
      const handleForms = createFormsHandler({
        env: {
          ...readEnv(join(config.root, '.env')),
          ...readEnv(join(config.root, '.env.gmail')),
          ...process.env,
        },
      });

      middlewares.use(async (incoming, outgoing, next) => {
        const path = incoming.url?.split('?')[0];
        if (path !== quoteEndpoint) return next();

        try {
          const request = new Request(`http://${incoming.headers.host}${incoming.url}`, {
            method: incoming.method,
            headers: new Headers(incoming.headers),
            body: incoming.method === 'POST' ? Readable.toWeb(incoming) : undefined,
            duplex: 'half',
          });
          const response = await handleForms(request, incoming.socket.remoteAddress);
          outgoing.writeHead(response.status, Object.fromEntries(response.headers));
          outgoing.end(await response.text());
        } catch {
          outgoing.writeHead(400, {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          });
          outgoing.end(JSON.stringify({ ok: false }));
        }
      });
    },
  };
}
