import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { afterEach, expect, test, vi } from 'vitest';
import { canScanQr, qrDataUrl, scanQr } from '../src/ui/shared/qr';

type G = Record<string, unknown>;

afterEach(() => {
  delete (globalThis as G).BarcodeDetector;
  delete (window as unknown as G).BarcodeDetector;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('qrDataUrl devolve um PNG em data URL', async () => {
  const url = await qrDataUrl('https://led.smartvideo.tech/#p=abc');
  expect(url.startsWith('data:image/png;base64,')).toBe(true);
  expect(url.length).toBeGreaterThan(200);
});

test('qrDataUrl: round-trip com jsQR devolve o mesmo link', async () => {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_';
  const payload = Array.from({ length: 600 }, (_, i) => chars[(i * 37 + 11) % chars.length]).join('');
  const link = `https://led.smartvideo.tech/#p=${payload}`;
  const url = await qrDataUrl(link, 512);
  const png = PNG.sync.read(Buffer.from(url.split(',')[1] ?? '', 'base64'));
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  expect(code?.data).toBe(link);
});

function mockCamera(values: string[][]) {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  const getUserMedia = vi.fn(async () => stream);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  const formats: string[][] = [];
  let call = 0;
  class FakeDetector {
    constructor(opts: { formats: string[] }) {
      formats.push(opts.formats);
    }
    async detect() {
      return (values[Math.min(call++, values.length - 1)] ?? []).map((rawValue) => ({ rawValue }));
    }
  }
  (globalThis as G).BarcodeDetector = FakeDetector;
  (window as unknown as G).BarcodeDetector = FakeDetector;
  return { track, getUserMedia, formats };
}

function video(): HTMLVideoElement {
  const v = document.createElement('video');
  v.play = vi.fn(async () => undefined);
  v.pause = vi.fn();
  // O happy-dom só aceita MediaStream verdadeiros em `srcObject`.
  Object.defineProperty(v, 'srcObject', { configurable: true, writable: true, value: null });
  return v;
}

const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('canScanQr só com BarcodeDetector e câmara', () => {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
  expect(canScanQr()).toBe(false);
  mockCamera([[]]);
  expect(canScanQr()).toBe(true);
});

test('scanQr: câmara traseira, lê o QR, chama onResult uma vez e desliga a câmara', async () => {
  const cam = mockCamera([[], [], ['https://x/#p=QR']]);
  const got: string[] = [];
  scanQr(video(), (t) => got.push(t));
  await vi.waitFor(() => expect(got).toEqual(['https://x/#p=QR']), { timeout: 3000 });
  expect(cam.getUserMedia).toHaveBeenCalledWith({ video: { facingMode: 'environment' }, audio: false });
  expect(cam.formats).toEqual([['qr_code']]);
  expect(cam.track.stop).toHaveBeenCalled();
  await tick(600);
  expect(got).toHaveLength(1);
});

test('scanQr: stop() desliga a câmara e pára a leitura', async () => {
  const cam = mockCamera([[]]);
  const got: string[] = [];
  const v = video();
  const s = scanQr(v, (t) => got.push(t));
  await vi.waitFor(() => expect(v.srcObject).not.toBeNull());
  s.stop();
  expect(cam.track.stop).toHaveBeenCalled();
  expect(v.srcObject).toBeNull();
  await tick(400);
  expect(got).toEqual([]);
});

test('scanQr: stop() antes de a câmara responder também a desliga', async () => {
  const cam = mockCamera([['nunca']]);
  const got: string[] = [];
  const s = scanQr(video(), (t) => got.push(t));
  s.stop();
  await vi.waitFor(() => expect(cam.track.stop).toHaveBeenCalled());
  await tick(400);
  expect(got).toEqual([]);
});

test('scanQr: câmara recusada → onError', async () => {
  mockCamera([[]]);
  (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('NotAllowedError'));
  const errs: unknown[] = [];
  scanQr(video(), () => undefined, (e) => errs.push(e));
  await vi.waitFor(() => expect(errs).toHaveLength(1));
});
