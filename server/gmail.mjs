import { OAuth2Client } from 'google-auth-library';
import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { z } from 'zod';

const gmailSendUrl = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const mailbox = z.email();

export async function buildSubmissionEmail(quote, { sender, recipient }) {
  const fields = [
    ['Nombre', quote.nombre],
    ['Empresa o proyecto', quote.empresa],
    ['Correo electrónico', quote.email],
    ['Teléfono', quote.telefono],
    ['Evento', quote.tipo],
    ['Fecha prevista', quote.fecha],
    ['Asistentes', quote.asistentes],
    ['Formato', quote.formato],
    ['Horario', quote.horario],
    ['Servicios', quote.servicios.join(', ')],
    ['Detalles', quote.detalles],
    ['Consentimiento para novedades', quote.marketing === 'Sí' ? 'Sí' : 'No'],
  ];
  const text = [
    'Solicitud de presupuesto recibida desde la web de Republikken Maó.',
    '',
    ...fields.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`),
  ].join('\n');

  return new MailComposer({
    from: { name: 'Web Republikken Maó', address: sender },
    to: recipient,
    replyTo: quote.email,
    subject: 'Nueva solicitud de presupuesto | Republikken Maó',
    text,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
    .compile()
    .build();
}

export function createGmailSender(env) {
  let oauth;
  let smtp;

  return async (quote) => {
    const {
      GMAIL_CLIENT_ID: clientId,
      GMAIL_CLIENT_SECRET: clientSecret,
      GMAIL_REFRESH_TOKEN: refreshToken,
      GMAIL_SENDER: sender,
      GMAIL_APP_PASSWORD: appPassword,
      FORM_RECIPIENT: recipient = 'contacto@republikkenmao.com',
    } = env;
    const smtpPassword = appPassword?.replace(/\s/g, '');
    if (
      (!smtpPassword && (!clientId || !clientSecret || !refreshToken)) ||
      !mailbox.safeParse(sender).success ||
      !mailbox.safeParse(recipient).success
    ) {
      throw Object.assign(new Error('Gmail is not configured'), { code: 'GMAIL_UNAVAILABLE' });
    }

    const raw = await buildSubmissionEmail(quote, { sender, recipient });
    if (smtpPassword) {
      smtp ??= nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 587,
        secure: false,
        requireTLS: true,
        auth: { user: sender, pass: smtpPassword },
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 10000,
      });
      const { accepted } = await smtp.sendMail({ envelope: { from: sender, to: recipient }, raw });
      if (!accepted.length) throw new Error('Gmail did not accept the recipient');
      return;
    }

    if (!oauth) {
      oauth = new OAuth2Client({
        clientId,
        clientSecret,
        transporterOptions: { timeout: 8000 },
      });
      oauth.setCredentials({ refresh_token: refreshToken });
    }

    const { data } = await oauth.request({
      url: gmailSendUrl,
      method: 'POST',
      data: { raw: raw.toString('base64url') },
      timeout: 9000,
      retry: false,
    });
    if (!data?.id) throw new Error('Gmail did not confirm the submission');
  };
}
