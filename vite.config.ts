import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

/**
 * Génère dist/sw.js à partir de sw-template.js : liste de tous les fichiers du build
 * à mettre en cache, et numéro de version qui change à chaque modification.
 */
function serviceWorker(): Plugin {
  return {
    name: 'pointage-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const publicDir = join(root, 'public');
      const publicFiles = listFiles(publicDir).map((f) => relative(publicDir, f).split('\\').join('/'));
      const bundleFiles = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const files = [...new Set(['index.html', ...bundleFiles, ...publicFiles])].sort();

      const hash = createHash('sha256');
      for (const name of bundleFiles.sort()) {
        const item = bundle[name];
        hash.update(name);
        hash.update(item.type === 'chunk' ? item.code : item.source);
      }
      for (const f of publicFiles) {
        hash.update(f);
        hash.update(readFileSync(join(publicDir, f)));
      }
      const template = readFileSync(join(root, 'sw-template.js'), 'utf8');
      hash.update(template);

      const source = template
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__PRECACHE__', JSON.stringify(['./', ...files], null, 2));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  // chemins relatifs : marche à la racine d'un domaine comme dans un sous-dossier GitHub Pages
  base: './',
  plugins: [serviceWorker()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
