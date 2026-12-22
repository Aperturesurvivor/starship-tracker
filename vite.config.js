import { defineConfig } from 'vite';

/** Lets the browser fetch the 3D code at the same time as the small first file. */
const preload = { name: 'preload-main', transformIndexHtml: { order: 'post', handler(html, { bundle }) {
  const main = Object.values(bundle ?? {}).find((c) => c.type === 'chunk' && c.name === 'main'); if (!main) return html;
  return [{ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `./${main.fileName}` }, injectTo: 'head' }];
} } };

export default defineConfig({
  base: './', plugins: [preload],
  build: { target: ['safari15.4', 'chrome100', 'firefox100'], chunkSizeWarningLimit: 2000 },
  // Lets the preview server answer on a private network name.
  preview: { allowedHosts: ['.ts.net'] },
});
