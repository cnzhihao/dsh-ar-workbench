/**
 * Host half of the AR workbench bundle.
 * - Opens the plugin-owned KV unit on the storage hub (closed on unload).
 * - Serves the page's HTTP API under /api/ar-workbench.
 * - Registers the agent tool backed by the same service.
 */
import { openStore } from './ar-domain.js';
import { ArService } from './ar-service.js';
import { createHandler, API_PREFIX } from './ar-api.js';
import { defineTools } from './ar-tools.js';

export const name = 'ar-workbench';
export const inject = ['storage', 'webServer', 'tools'];

export async function apply(ctx) {
  const store = await openStore(ctx, ctx.logger);
  ctx.effect(() => () => store.close());

  const service = new ArService(store);

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    auth: 'required',
    handler: createHandler(service),
  }));

  for (const tool of defineTools(service)) {
    ctx.effect(() => ctx.tools.register(tool));
  }
}
