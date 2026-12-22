import { registerHooks } from 'node:module';

const mock = new URL('./sdk-mock.mjs', import.meta.url).href;
const config = new URL('./config-mock.mjs', import.meta.url).href;
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === 'sdk' || spec === 'sdk/db') return { url: mock, shortCircuit: true };
    if (spec.endsWith('/config.js')) return { url: config, shortCircuit: true };
    const r = next(spec, ctx);
    return r.url.includes('/tgcloud/') && !r.url.includes('node_modules') ? { ...r, format: 'module' } : r;
  },
});
