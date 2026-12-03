import { handleForms } from '../server/forms.mjs';

export default {
  fetch(request) {
    return handleForms(request, request.headers.get('x-vercel-forwarded-for'));
  },
};
