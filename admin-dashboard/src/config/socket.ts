/**
 * MESSAY Admin — configuration centralisée de Socket.IO.
 * VITE_API_URL contient /api ; Socket.IO utilise l'origine.
 */

const apiUrl = String(import.meta.env.VITE_API_URL || '').trim();

const configuredSocketUrl = String(
  import.meta.env.VITE_SOCKET_URL || ''
).trim();

export const SOCKET_URL = (
  configuredSocketUrl ||
  apiUrl.replace(/\/api\/?$/, '') ||
  (import.meta.env.DEV ? 'http://127.0.0.1:5000' : '')
).replace(/\/+$/, '');
