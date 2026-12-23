// MapLibre GL v6 starts its web worker from `import.meta.url`, which Next's bundler rewrites,
// leaving a dead worker (GeoJSON layers silently never render). We serve the worker files
// untouched from /public/maplibre and point MapLibre at them with setWorkerUrl().
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'maplibre-gl', 'dist');
const dest = join(root, 'public', 'maplibre');
mkdirSync(dest, { recursive: true });
for (const f of ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']) cpSync(join(src, f), join(dest, f));
console.log('[maplibre] worker files copied to public/maplibre');
