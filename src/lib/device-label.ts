/**
 * Human-readable device name from a browser user agent, e.g. "SM-A536E · Android 13 · Chrome 120".
 * Browsers do not expose the real device name (Settings > About phone), so this is the closest
 * the server can record: model, OS version and browser version.
 */
export function deviceLabel(ua: string | null): string {
  if (!ua) return 'Unknown device';
  const v = (re: RegExp) => ua.match(re)?.[1];

  // [name, version-pattern]; name first so the two can't be swapped at the call site
  const [browserName, browserRe] = ([
    ['Edge', /Edg(?:A|iOS)?\/([\d.]+)/],
    ['Samsung Internet', /SamsungBrowser\/([\d.]+)/],
    ['Firefox', /Firefox\/([\d.]+)/],
    ['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/],
    ['Safari', /Version\/([\d.]+).*Safari\//],
  ] as const).find(([, re]) => re.test(ua)) ?? [];
  const browser = browserName && browserRe ? `${browserName} ${v(browserRe)}` : '';

  const windows = v(/Windows NT ([\d.]+)/);
  const android = v(/Android[ /]([\d.]+)/);
  const ios = v(/(?:iPhone OS|CPU OS) (\d+)[_.]\d+/);
  const os = windows
    ? windows === '10.0' ? 'Windows 10/11' : `Windows ${windows}`
    : android ? `Android ${android}`
    : ios ? `iOS ${ios}`
    : /iPhone|iPad|iPod/.test(ua) ? 'iOS'
    : /Mac OS X/.test(ua) ? 'Mac'
    : /Linux/.test(ua) ? 'Linux'
    : '';

  // The token after "Android x" inside "(...)" is the model, optionally followed by "Build/..."
  const parts = ua.split('(')[1]?.split(')')[0].split(';').map((s) => s.trim()) ?? [];
  const androidIndex = parts.findIndex((p) => /^Android[ /]\d/.test(p));
  const model = androidIndex >= 0 ? parts[androidIndex + 1]?.split('Build/')[0].trim() : '';
  // "wv" (webview) and "K" (privacy-reduced user agent) are not models
  const cleanModel = model && model.length > 1 && model !== 'wv' ? model : '';

  const inApp = /\bwv\b/.test(ua) ? ' (in-app browser)' : '';
  return [cleanModel, os, browser].filter(Boolean).join(' · ') + inApp;
}
