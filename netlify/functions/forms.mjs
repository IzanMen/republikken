import { handleForms } from '../../server/forms.mjs';

export const config = { path: '/api/forms' };

export default function (request, context) {
  return handleForms(request, context.ip);
}
