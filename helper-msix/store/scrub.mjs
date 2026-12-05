// Makes msstore's own words safe to show in a log.

/** Text with the signed parts of any Azure upload address, and any Partner Center secret in the environment, blanked out. */
export function scrub(text, env = process.env) {
  let out = String(text ?? '').replace(/\u001b\[[0-9;]*m/g, '').replace(/(https:\/\/[^\s"'?]+)\?[^\s"']*/g, '$1?***');
  for (const key of ['STORE_TENANT_ID', 'STORE_SELLER_ID', 'STORE_CLIENT_ID', 'STORE_CLIENT_SECRET']) {
    const value = String(env[key] ?? '').replace(/\s+/g, '');
    if (value.length >= 4) for (const form of new Set([value, encodeURIComponent(value)])) out = out.split(form).join('***');
  }
  return out;
}
