// Rasteriza public/icons/icon.svg para os PNG da PWA.
// Os ícones do Tauri geram-se à parte: `npx tauri icon public/icons/icon.svg`.
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const dir = fileURLToPath(new URL('../public/icons/', import.meta.url));
const svg = readFileSync(`${dir}icon.svg`);
mkdirSync(dir, { recursive: true });

// density alto para o SVG de 128 px não ficar pixelizado ao ampliar.
const render = (size) => sharp(svg, { density: Math.ceil((72 * size) / 128) * 2 }).resize(size, size);

for (const size of [128, 192, 256, 512]) {
  await render(size).png().toFile(`${dir}icon-${size}.png`);
}
await render(180).png().toFile(`${dir}apple-touch-icon.png`);

// Maskable: ícone a 80 % centrado num quadrado #1B2028 de 512 px.
const inner = await render(410).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#1B2028' } })
  .composite([{ input: inner, gravity: 'centre' }])
  .png()
  .toFile(`${dir}maskable-512.png`);

console.log('icones gerados em', dir);
