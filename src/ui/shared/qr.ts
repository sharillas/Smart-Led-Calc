/**
 * PNG (data URL) com o QR do texto; correção 'M' e margem 2 (lê-se bem num ecrã ou em papel).
 * O `qrcode` só é carregado quando é preciso (fica fora do bundle inicial).
 */
export async function qrDataUrl(text: string, sizePx = 512): Promise<string> {
  const { default: QRCode } = await import('qrcode');
  return QRCode.toDataURL(text, { errorCorrectionLevel: 'M', margin: 2, width: sizePx });
}

/** O mínimo do `BarcodeDetector` que usamos (o lib.dom ainda não o declara). */
interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<DetectedBarcode[]>;
}
type BarcodeDetectorCtor = new (opts: { formats: string[] }) => BarcodeDetectorLike;

const POLL_MS = 250;

function detectorCtor(): BarcodeDetectorCtor | undefined {
  return (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
}

/** Há leitor de QR nativo e câmara? Sem isto a UI não mostra "Ler QR". */
export function canScanQr(): boolean {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window && typeof navigator.mediaDevices?.getUserMedia === 'function';
}

/**
 * Liga a câmara traseira no `video` e procura um QR a cada ~250 ms.
 * Ao primeiro QR lido pára sozinho e chama `onResult`. `stop()` desliga a câmara (pode ser chamado a qualquer momento).
 */
export function scanQr(video: HTMLVideoElement, onResult: (text: string) => void, onError?: (e: unknown) => void): { stop(): void } {
  let stopped = false;
  let stream: MediaStream | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let busy = false;

  function stop(): void {
    stopped = true;
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video.pause?.();
    video.srcObject = null;
  }

  const Ctor = detectorCtor();
  if (!Ctor || !navigator.mediaDevices?.getUserMedia) {
    queueMicrotask(() => onError?.(new Error('sem leitor de QR')));
    return { stop };
  }
  const detector = new Ctor({ formats: ['qr_code'] });

  navigator.mediaDevices
    .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
    .then(async (s) => {
      if (stopped) {
        // Fecharam a folha antes de a câmara responder.
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = s;
      video.srcObject = s;
      video.setAttribute('playsinline', '');
      video.muted = true;
      try {
        await video.play();
      } catch {
        /* alguns browsers recusam play() sem gesto; o detetor tenta na mesma */
      }
      if (stopped) return;
      timer = setInterval(() => {
        if (busy || stopped) return;
        busy = true;
        detector
          .detect(video)
          .then((codes) => {
            const value = codes.find((c) => c.rawValue)?.rawValue;
            if (value && !stopped) {
              stop();
              onResult(value);
            }
          })
          .catch(() => {
            /* frame ainda sem imagem: tenta no próximo */
          })
          .finally(() => {
            busy = false;
          });
      }, POLL_MS);
    })
    .catch((e: unknown) => {
      if (!stopped) onError?.(e);
    });

  return { stop };
}
