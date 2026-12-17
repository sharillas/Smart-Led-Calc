import { expect, test } from 'vitest';
import { CANONICAL_ORIGIN, shareBaseUrl, type OriginEnv } from '../src/ui/shared/origin';

const web: OriginEnv = { tauri: false, protocol: 'https:', hostname: 'led.smartvideo.tech', origin: 'https://led.smartvideo.tech', base: '/beta/' };

test('web em https: origem atual + BASE_URL (a beta fica em /beta/)', () => {
  expect(shareBaseUrl(web)).toBe('https://led.smartvideo.tech/beta/');
  expect(shareBaseUrl({ ...web, base: '/' })).toBe('https://led.smartvideo.tech/');
});

test('app Tauri (Windows/Android e macOS): endereço de produção, ou VITE_SHARE_ORIGIN', () => {
  expect(shareBaseUrl({ ...web, tauri: true, protocol: 'http:', hostname: 'tauri.localhost', origin: 'http://tauri.localhost', base: '/' })).toBe(CANONICAL_ORIGIN);
  expect(shareBaseUrl({ ...web, tauri: true, protocol: 'tauri:', hostname: 'localhost', origin: 'tauri://localhost', base: '/' })).toBe('https://led.smartvideo.tech/');
  expect(shareBaseUrl({ ...web, tauri: true, shareOrigin: 'https://exemplo.pt/' })).toBe('https://exemplo.pt/');
});

test('fora de https ou em localhost: endereço de produção', () => {
  expect(shareBaseUrl({ ...web, protocol: 'http:', hostname: 'localhost', origin: 'http://localhost:5173', base: '/' })).toBe(CANONICAL_ORIGIN);
  expect(shareBaseUrl({ ...web, protocol: 'http:', hostname: '192.168.1.20', origin: 'http://192.168.1.20:4173', base: '/' })).toBe(CANONICAL_ORIGIN);
  expect(shareBaseUrl({ ...web, hostname: 'tauri.localhost', origin: 'https://tauri.localhost', base: '/' })).toBe(CANONICAL_ORIGIN);
  expect(shareBaseUrl({ ...web, protocol: 'http:', hostname: 'localhost', origin: 'http://localhost:5173', shareOrigin: 'https://exemplo.pt/' })).toBe('https://exemplo.pt/');
});
