import {defineConfig} from 'vitest/config';
export default defineConfig({resolve:{alias:{'virtual:assets':new URL('./tests/fixtures/assets.ts',import.meta.url).pathname}},test:{include:['tests/unit/**/*.test.ts','tests/integration/**/*.test.ts'],reporters:['default','json'],outputFile:{json:'docs/test-results.json'}}});
