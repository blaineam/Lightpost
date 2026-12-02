// Sending the sign-in email. Written for Resend's HTTP API; any provider with a
// similar call can replace it without touching the rest.

export async function sendMail(env, { to, subject, text }, fetcher = fetch) {
  const response = await fetcher('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.MAIL_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to, subject, text }),
  });
  if (!response.ok) throw new Error(`The mail service answered ${response.status}`);
}
