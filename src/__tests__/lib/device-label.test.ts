import { deviceLabel } from '@/lib/device-label';

it('names an Android phone by model, OS and browser', () => {
  expect(deviceLabel('Mozilla/5.0 (Linux; Android 13; SM-A536E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'))
    .toBe('Samsung SM-A536E · Android 13 · Chrome 120.0.0.0');
});

it('names an iPhone, a Windows PC and a Mac', () => {
  expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1'))
    .toBe('iOS 17 · Safari 17.1');
  expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0'))
    .toBe('Windows 10/11 · Edge 120.0.0.0');
  expect(deviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'))
    .toBe('Mac · Chrome 120.0.0.0');
});

it('drops placeholders that are not a model, and flags in-app browsers', () => {
  expect(deviceLabel('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'))
    .toBe('Android 10 · Chrome 120.0.0.0');
  expect(deviceLabel('Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36'))
    .toBe('Google Pixel 7 · Android 13 · Chrome 120.0.0.0 (in-app browser)');
});

it('uses the client-sent model when the user agent is frozen', () => {
  const frozen = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36';
  expect(deviceLabel(frozen)).toBe('Android 10 · Chrome 158.0.0.0');
  expect(deviceLabel(frozen, 'SM-A536E')).toBe('Samsung SM-A536E · Android 10 · Chrome 158.0.0.0');
  expect(deviceLabel(frozen, 'RMX3785')).toBe('Realme RMX3785 · Android 10 · Chrome 158.0.0.0');
  expect(deviceLabel(frozen, 'CPH2381')).toBe('Oppo/OnePlus CPH2381 · Android 10 · Chrome 158.0.0.0');
});

it('does not throw on odd input', () => {
  expect(deviceLabel(null)).toBe('Unknown device');
  expect(deviceLabel('curl/8.0')).toBe('');
});
