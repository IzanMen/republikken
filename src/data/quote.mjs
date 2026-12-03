export const quoteEndpoint = '/api/forms';
export const eventCapacity = { tables: 24, auditorium: 70 };
export const eventTypes = [
  'Presentación de producto',
  'Formación o taller',
  'Reunión de empresa',
  'Junta de propietarios',
  'Encuentro profesional o cultural',
  'Evento o encuentro privado',
  'Otro evento',
];
export const eventFormats = {
  auditorium: 'Auditorio',
  tables: 'Taller con mesas',
  undecided: 'Por definir',
};
export const eventServices = [
  'Catering',
  'Montaje a medida',
  'Acompañamiento',
  'Sala contigua',
  'Despacho auxiliar',
];
export const quoteLimits = {
  nombre: 100,
  empresa: 120,
  email: 180,
  telefono: 30,
  horario: 150,
  detalles: 2000,
};
