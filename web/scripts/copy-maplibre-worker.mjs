// Copia o web worker do maplibre-gl para /public, antes do `next dev` e do `next build`
// (scripts predev/prebuild do package.json; a Vercel roda o prebuild).
//
// Por quê: o maplibre-gl 6 procura o worker em "./maplibre-gl-worker.mjs" relativo
// ao próprio arquivo. Depois de empacotado pelo Next, esse endereço cai numa página
// HTML e o mapa fica sem tiles nem círculo. O RegionMap aponta para esta cópia com
// setWorkerUrl. A cópia sai SEMPRE da versão instalada (não vai para o git).
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const webDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const packageJson = require.resolve('maplibre-gl/package.json');
const source = path.join(path.dirname(packageJson), 'dist', 'maplibre-gl-worker.mjs');
const targetDir = path.join(webDir, 'public', 'maplibre');

mkdirSync(targetDir, { recursive: true });
copyFileSync(source, path.join(targetDir, 'maplibre-gl-worker.mjs'));
console.log('maplibre-gl worker copiado para public/maplibre/');
