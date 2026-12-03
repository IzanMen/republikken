import { z } from 'zod';
import { rates } from './rates';
import { eventCapacity, quoteEndpoint } from './quote.mjs';
export { eventCapacity };

export const bookingTermsPath = '/condiciones-reserva-cancelacion';
export const openingHours = {
  dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  opens: '08:00',
  closes: '22:00',
};
export const privateEvents =
  'Se admiten eventos y encuentros privados, siempre que no incluyan música a alto volumen.';
export const fitnessCapacity = 10;

const mirandaAddress = 'Plaza Miranda, 14';
const mirandaMapQuery = `${mirandaAddress}, Maó, Menorca`;
export const miranda = {
  id: 'miranda',
  name: 'Despachos de Plaza Miranda',
  slug: '/plaza-miranda',
  address: mirandaAddress,
  detail: 'Una segunda sede de Republikken en Maó con despachos privados.',
  mapQuery: mirandaMapQuery,
  maps: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mirandaMapQuery)}`,
} as const;

export const site = {
  name: 'Republikken',
  tagline: 'Compartiendo ideas, energía y espacio',
  phone: '+34652505948',
  phoneDisplay: '652 505 948',
  email: 'contacto@republikkenmao.com',
  address: 'C/ Doctor Camps, 35',
  secondEntrance: 'Av. Josep Anselm Clavé, 56',
  postalCode: '07703',
  city: 'Maó',
  island: 'Menorca',
  hours: `Lunes a domingo, de ${openingHours.opens.replace(/^0/, '')} a ${openingHours.closes}`,
  instagram: 'https://www.instagram.com/republikkenmao/',
  geo: { latitude: 39.8850761, longitude: 4.2593688 },
  maps: 'https://maps.app.goo.gl/N8jut3NzfJrWbjrJA',
  googleReviews: 'https://www.google.com/maps?cid=14497916965314373681',
  cobot: {
    general: 'https://republikken-mao.cobot.me/book',
    passes: 'https://republikken-mao.cobot.me/',
    despacho:
      'https://republikken-mao.cobot.me/book/4d613274f02a51d322ec03287ebb7bd4/eed6f19835535c773b0f19ff04999bb0?capacity=1',
    eventos:
      'https://republikken-mao.cobot.me/book/4d613274f02a51d322ec03287ebb7bd4/1a00eb949a2180023cfd9be218d875d2?capacity=1',
    fitness:
      'https://republikken-mao.cobot.me/book/4d613274f02a51d322ec03287ebb7bd4/f30ca40344698d0cdb3ef11200003dba?capacity=1',
    miranda: '',
  },
  formEndpoint: import.meta.env.PUBLIC_FORM_ENDPOINT || quoteEndpoint,
  analytics: {
    provider: 'umami' as const,
    websiteId: import.meta.env.PUBLIC_UMAMI_WEBSITE_ID || '',
    scriptUrl: import.meta.env.PUBLIC_UMAMI_SCRIPT_URL || 'https://cloud.umami.is/script.js',
  },
  // Textos legales revisados por Fran (noviembre de 2026).
  legalVerified: true,
  legal: { owner: 'Republikken C.B.', taxId: 'E72910722' },
  chamber: { enabled: false, image: '/brand/sello-club-camara.svg', href: '' },
  socialProof: {
    enabled: false,
    testimonials: [] as { quote: string; author: string }[],
    brands: [] as { name: string; image: string }[],
  },
  locales: { active: ['es'], planned: ['ca', 'en'] },
};

export const faqSchema = z.object({
  question: z.string(),
  answer: z.string(),
  link: z.object({ href: z.string(), label: z.string() }).optional(),
});
export type FAQItem = z.infer<typeof faqSchema>;
export const spaceSchema = z.object({
  id: z.enum(['despacho', 'eventos', 'fitness']),
  name: z.string(),
  shortName: z.string(),
  slug: z.string(),
  price: z.number().positive(),
  from: z.boolean(),
  lead: z.string(),
  detail: z.string(),
  metric: z.string(),
  includes: z.array(z.string()),
});

export const spaces = spaceSchema.array().parse([
  {
    id: 'despacho',
    name: 'Despacho privado',
    shortName: 'Trabajar',
    slug: '/profesionales',
    price: rates.despacho,
    from: true,
    lead: 'Un espacio a la altura de tu trabajo.',
    detail:
      'Recibe a tus clientes, concéntrate o trabaja por un día. Un despacho cerrado, amueblado y con buena luz, solo para ti.',
    metric: 'Privacidad · Por horas o días',
    includes: [
      'Despacho cerrado y amueblado',
      'Buena luz',
      'Acceso a zonas comunes',
      'Todo incluido',
    ],
  },
  {
    id: 'eventos',
    name: 'Sala de eventos',
    shortName: 'Compartir',
    slug: '/eventos-formaciones',
    price: rates.eventos,
    from: true,
    lead: 'Tú traes la idea. Nosotros, el espacio.',
    detail:
      'Presentaciones, cursos y encuentros profesionales. Una sala versátil con proyección, sonido y catering a tu medida.',
    metric: `Hasta ${eventCapacity.tables} con mesas o ${eventCapacity.auditorium} en auditorio`,
    includes: [
      'Proyector y pantalla',
      'Altavoz y wifi',
      `${eventCapacity.auditorium} personas en auditorio`,
      `${eventCapacity.tables} personas con mesas`,
    ],
  },
  {
    id: 'fitness',
    name: 'Sala de yoga, pilates y fitness',
    shortName: 'Moverte',
    slug: '/entrenadores-fitness',
    price: rates.fitness,
    from: false,
    lead: 'Tu energía necesita su espacio.',
    detail:
      'Entrena, da clase o acompaña a tus clientes. Sala equipada para entrenamiento funcional, yoga y pilates, en exclusiva.',
    metric: `Hasta ${fitnessCapacity} personas · Uso exclusivo`,
    includes: [
      'Esterillas y bloques',
      'Bandas elásticas',
      'Mancuernas y barras con peso',
      'Material de pilates',
    ],
  },
]);
export type Space = z.infer<typeof spaceSchema>;
export type BookableSpaceId = Space['id'] | typeof miranda.id;
export const spaceForPath = (path: string) =>
  (path === miranda.slug ? miranda : spaces.find((s) => s.slug === path)) ||
  (path === '/reuniones-empresas' ? spaces.find((s) => s.id === 'eventos') : undefined);
export const spaceById = (id: string) => spaces.find((s) => s.id === id) || spaces[0];
export const priceLabel = (s: Space) => `${s.from ? 'Desde ' : ''}${s.price} €/h + IVA`;
export const whatsapp = (
  message = 'Hola, Fran. Me gustaría saber más sobre los espacios de Republikken.',
) => `https://wa.me/34652505948?text=${encodeURIComponent(message)}`;
export function reserveLink(id?: BookableSpaceId) {
  const directUrl = id && site.cobot[id];
  if (directUrl) {
    return {
      href: directUrl,
      target: '_blank',
      rel: 'noopener noreferrer',
      'data-track': 'reserve_click',
      'data-space': id,
    };
  }
  return { href: id ? `/reservar?espacio=${encodeURIComponent(id)}` : '/reservar' };
}

export const bookingOptions = [
  ...spaces.map((s) => ({ ...s, address: site.address, priceText: priceLabel(s) })),
  { ...miranda, metric: 'Despachos privados', priceText: 'Tarifas en Cobot' },
];
export function cobotBooking(id: BookableSpaceId, name: string) {
  const directUrl = site.cobot[id];
  return {
    href: directUrl || site.cobot.general,
    hint: directUrl
      ? 'Consulta la disponibilidad, el precio total y las condiciones en Cobot.'
      : `En el calendario de Cobot, busca «${name}». Si no aparece, consulta con Fran.`,
    direct: Boolean(directUrl),
  };
}

export const commonFAQ = faqSchema.array().parse([
  {
    question: '¿Puedo reservar solo una hora?',
    answer:
      'Los espacios se alquilan por horas, sin permanencia. Consulta en el calendario las franjas y condiciones disponibles para el espacio que necesitas.',
  },
  {
    question: '¿Qué está incluido en el precio?',
    answer:
      'Todo incluido: limpieza, suministros y climatización. El despacho incluye acceso a zonas comunes; las salas, el equipamiento indicado en su ficha. Los precios se muestran sin IVA. El catering y los servicios de montaje o acompañamiento se presupuestan aparte.',
  },
  {
    question: '¿Tengo que firmar un contrato de alquiler?',
    answer:
      'No hay contrato de alquiler de larga duración ni permanencia. Reservas el tiempo que necesitas y aceptas las condiciones de la reserva.',
  },
  {
    question: '¿Puedo organizar un evento o encuentro privado?',
    answer: privateEvents,
  },
  {
    question: '¿Cómo accedo al espacio y qué pasa si cancelo?',
    answer:
      'Recibirás las instrucciones de acceso tras reservar. El plazo para cambiar o cancelar gratis depende del espacio reservado.',
    link: {
      href: `${bookingTermsPath}#cambios-y-cancelaciones`,
      label: 'Consulta las condiciones de reserva y cancelación',
    },
  },
  {
    question: '¿Cuál es el horario de los espacios?',
    answer: `${site.hours}.`,
  },
]);
