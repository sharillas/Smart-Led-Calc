import { expect, test } from 'vitest';
import { APP_VERSION } from '../src/version';

test('versão exposta', () => {
  expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/);
});
