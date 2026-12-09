import { defineConfig } from '@playwright/test';

// The regression suite: the built app (dist/index.html) in a real browser, with made-up pieces, checking the
// things that have gone wrong before. Run with `pnpm regression` after `pnpm build`.
export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  workers: 2,
  reporter: [['list']],
  use: {
    viewport: { width: 1000, height: 900 },
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
  },
});
