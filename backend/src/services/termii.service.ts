const PHONE_REGEX = /^\+2250[157]\d{8}$/;

export async function sendTermiiSms(
  phone: string,
  message: string
): Promise<void> {
  if (!PHONE_REGEX.test(phone)) {
    throw new Error('Numéro ivoirien invalide');
  }

  if (!message.trim() || message.length > 160) {
    throw new Error('Message SMS invalide');
  }

  const apiKey = process.env.TERMII_API_KEY?.trim();
  const sender = process.env.TERMII_SENDER_ID?.trim();
  const baseUrl = process.env.TERMII_BASE_URL?.trim();

  if (!apiKey || !sender || !baseUrl) {
    throw new Error('Configuration Termii manquante');
  }

  if (!/^[A-Za-z0-9]{1,11}$/.test(sender)) {
    throw new Error('Sender ID Termii invalide');
  }

  const url = new URL(baseUrl);

  if (
    url.protocol !== 'https:' ||
    !(
      url.hostname === 'termii.com' ||
      url.hostname.endsWith('.termii.com')
    ) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('URL Termii invalide');
  }

  const endpoint =
    `${url.origin}${url.pathname.replace(/\/$/, '')}/api/sms/send`
      .replace(/\/api\/api\/sms\/send$/, '/api/sms/send');

  let response: Response;

  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        api_key: apiKey,
        to: phone.replace('+', ''),
        from: sender,
        sms: message,
        type: 'plain',
        channel: process.env.TERMII_CHANNEL || 'dnd',
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new Error('Connexion au service Termii impossible');
  }

  if (!response.ok) {
    throw new Error(
      `Envoi Termii refusé (HTTP ${response.status})`
    );
  }

  const result: unknown = await response.json();

  if (
    !result ||
    typeof result !== 'object' ||
    !('code' in result) ||
    result.code !== 'ok' ||
    !('message_id' in result) ||
    !result.message_id
  ) {
    throw new Error("Termii n'a pas confirmé l'acceptation du SMS");
  }
}
