import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 배포본에만 넣는다. 개발 서버는 인라인 스크립트를 쓰기 때문에 이 정책으로는 동작하지 않는다.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  'connect-src https://developer-lostark.game.onstove.com',
  "img-src 'self' data: https://cdn-lostark.game.onstove.com",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

export default defineConfig({
  base: './', // 저장소 이름이 바뀌어도 동작하도록 상대 경로를 쓴다
  plugins: [
    react(),
    {
      name: 'csp',
      apply: 'build',
      transformIndexHtml: () => [
        { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
      ],
    },
  ],
});
