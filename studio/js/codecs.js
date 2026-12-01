// The only code that needs a real browser canvas, kept apart so everything
// else can be tested with stand-ins.

export function browserCodecs(window) {
  const { document } = window;

  const draw = (image, width, height) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, width, height);
    return { canvas, context };
  };

  const toBytes = (canvas, type, quality) =>
    new Promise((resolve, reject) => {
      canvas.toBlob(
        async (blob) => {
          if (!blob) reject(new Error('This picture is too large for the browser to process.'));
          else resolve({ type: blob.type, bytes: new Uint8Array(await blob.arrayBuffer()) });
        },
        type,
        quality,
      );
    });

  /** Load through an <img>, which handles SVG and respects photo orientation. */
  const decode = (blob) =>
    new Promise((resolve, reject) => {
      const url = window.URL.createObjectURL(blob);
      const image = new window.Image();
      image.onload = () => {
        const width = image.naturalWidth || 1200;
        const height = image.naturalHeight || 1200;
        resolve(Object.assign(image, { width, height, close: () => window.URL.revokeObjectURL(url) }));
      };
      image.onerror = () => {
        window.URL.revokeObjectURL(url);
        reject(new Error('decode failed'));
      };
      image.src = url;
    });

  return {
    decode,
    encode: (image, width, height, type, quality) => toBytes(draw(image, width, height).canvas, type, quality),
    pixels: async (image, width, height) => draw(image, width, height).context.getImageData(0, 0, width, height).data,
    /** Render an SVG string to image bytes (QR codes and business cards). */
    async rasterize(markup, width, height, type = 'image/png', quality = undefined) {
      const image = await decode(new window.Blob([markup], { type: 'image/svg+xml' }));
      const out = await toBytes(draw(image, width, height).canvas, type, quality);
      image.close();
      return out.bytes;
    },
  };
}
