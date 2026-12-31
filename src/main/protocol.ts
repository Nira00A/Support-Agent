import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { protocol, session } from 'electron';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};

const APP_POLICY = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' cobalt://content data:", "font-src 'self' data:",
  "connect-src 'self'", 'frame-src cobalt://content https://www.youtube-nocookie.com', "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');
// Lesson figures run code from the curriculum, so their page can draw and nothing else.
const FRAME_POLICY = [
  "default-src 'none'", 'script-src cobalt://content/figures/', "style-src 'unsafe-inline'", 'img-src data:', "base-uri 'none'", "form-action 'none'",
].join('; ');

/** Must run before the app is ready. */
export function registerScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: 'cobalt', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
}

/** Serves the interface from cobalt://app and the curriculum from cobalt://content. */
export function serveFiles(dirs: { app: string; content: string; resources: string }): void {
  protocol.handle('cobalt', async (request) => {
    const url = new URL(request.url);
    let path: string;
    try { path = decodeURIComponent(url.pathname).replace(/^\/+/, ''); } catch { return new Response(null, { status: 400 }); }
    const isFrame = url.host === 'content' && /^figures\/frame\.(html|js)$/.test(path);
    const root = isFrame ? dirs.resources : url.host === 'app' ? dirs.app : url.host === 'content' && /^(assets|figures)\//.test(path) ? dirs.content : null;
    const file = root && resolve(root, isFrame ? path.replace('figures/', 'figure-') : path);
    if (!root || !file || !file.startsWith(resolve(root) + sep)) return new Response(null, { status: 404 });
    try {
      const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
      const headers: Record<string, string> = { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' };
      if (type.startsWith('text/html')) headers['Content-Security-Policy'] = isFrame ? FRAME_POLICY : APP_POLICY;
      return new Response(new Uint8Array(await readFile(file)), { headers });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

export const YOUTUBE_EMBED = 'https://www.youtube-nocookie.com/embed/';
const YOUTUBE_HOSTS = /(^|\.)(youtube-nocookie\.com|youtube\.com|ytimg\.com|googlevideo\.com|ggpht\.com|gstatic\.com|googleapis\.com|google\.com)$/;
export const isYouTubePage = (url: string) => { try { const u = new URL(url); return u.protocol === 'https:' && /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/.test(u.hostname); } catch { return false; } };

/** The interface has no network. The one exception is YouTube's player, inside its own frame. */
export function blockNetwork(devServer: string | undefined): void {
  // First, because creating the session starts a download of spelling dictionaries.
  session.defaultSession.setSpellCheckerDictionaryDownloadURL('cobalt://none/');
  session.defaultSession.setSpellCheckerEnabled(false);
  const dev = devServer ? new URL(devServer).host : null;
  const web = { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] };
  session.defaultSession.webRequest.onBeforeRequest(web, ({ url, resourceType, frame }, done) => {
    const { host, hostname, protocol: scheme } = new URL(url);
    const player = scheme === 'https:' && YOUTUBE_HOSTS.test(hostname) && (resourceType === 'subFrame' ? url.startsWith(YOUTUBE_EMBED) : inPlayer(frame));
    done({ cancel: !(player || (dev !== null && host === dev)) });
  });
  // YouTube asks every app that embeds its player to say which app it is.
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [`${YOUTUBE_EMBED}*`] }, ({ requestHeaders }, done) => done({ requestHeaders: { ...requestHeaders, Referer: 'https://com.cobalt.app/' } }));
  const mayAsk = (permission: string, from: string) => permission === 'clipboard-sanitized-write' || (permission === 'fullscreen' && from.startsWith(new URL(YOUTUBE_EMBED).origin));
  session.defaultSession.setPermissionRequestHandler((_contents, permission, done, details) => done(mayAsk(permission, details.requestingUrl)));
  session.defaultSession.setPermissionCheckHandler((_contents, permission, origin) => mayAsk(permission, origin));
}

const inPlayer = (frame: Electron.WebFrameMain | null | undefined) => { try { return Boolean(frame?.parent) && frame!.url.startsWith(YOUTUBE_EMBED); } catch { return false; } };

/** A separate, empty browser session for the fetcher. Every hop of a redirect is checked here too. */
export function fetchSession(allowed: (url: string) => boolean): Electron.Session {
  const own = session.fromPartition('cobalt-fetch', { cache: false });
  own.webRequest.onBeforeRequest(({ url }, done) => done({ cancel: !allowed(url) }));
  own.setPermissionRequestHandler((_contents, _permission, done) => done(false));
  return own;
}
