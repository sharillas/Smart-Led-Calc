/** Logos já rasterizados para PNG (data-URL); `null` quando não foi possível carregar. */
export type Logos = { redondo: string | null; banner: string | null };

/** jsPDF não lê SVG: busca o SVG e desenha-o num <canvas> ao tamanho pedido. */
async function svgToPng(url: string, pxW: number, pxH: number): Promise<string | null> {
  try {
    if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof fetch !== 'function') return null;
    const res = await fetch(url);
    if (!res.ok) return null;
    const svgText = await res.text();
    const blobUrl = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' }));
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('svg render'));
        img.src = blobUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = pxW;
      canvas.height = pxH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, pxW, pxH);
      return canvas.toDataURL('image/png');
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  } catch {
    return null;
  }
}

/** Carrega os logos do carimbo; falha sem lançar (→ `null`). */
export async function loadLogos(): Promise<Logos> {
  const base = import.meta.env.BASE_URL;
  const banner = await svgToPng(`${base}logos/logo-banner.svg`, 1300, 287);
  // redondo: reservado para o Export Project (1b); o PDF do plano só usa o banner.
  return { redondo: null, banner };
}
