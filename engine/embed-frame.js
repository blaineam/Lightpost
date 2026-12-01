// The document behind a custom HTML embed. The owner's code is stored encoded
// and written into the page only when the document is sandboxed (opaque
// origin). Opened directly, where it would share the website's origin, it
// shows nothing and runs nothing.

export function embedDocument(code) {
  const bytes = new TextEncoder().encode(code);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><base target="_blank"><title>Embedded content</title></head><body style="margin:0">
<script>
if (self.origin === 'null') {
  var data = atob('${btoa(binary)}');
  document.write(new TextDecoder().decode(Uint8Array.from(data, function (c) { return c.charCodeAt(0); })));
}
</script>
</body></html>
`;
}
