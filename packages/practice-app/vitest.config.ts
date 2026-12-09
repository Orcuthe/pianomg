import { configDefaults, defineConfig } from 'vitest/config';

// e2e/ is the regression suite, run in a real browser by Playwright (`pnpm regression`), not by vitest.
export default defineConfig({ test: { environment: 'happy-dom', exclude: [...configDefaults.exclude, 'e2e/**'] } });
