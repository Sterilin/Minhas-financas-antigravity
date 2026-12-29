import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_VERSION } from '@/config/appConfig';
import { RELEASE_NOTES } from '@/config/releaseNotes';

const ROOT = process.cwd();
const SCHEMAS_DIR = path.join(ROOT, 'schemas');

interface ManifestSchema {
  $schema: string;
  properties: {
    appVersion: { const: string };
    checkpoints: {
      default: Array<{ version: string; tag: string }>;
    };
  };
}

describe('Schemas & Version Sync', () => {
  const files = fs.readdirSync(SCHEMAS_DIR).filter((file) => file.endsWith('.json'));

  it('possui os 10 schemas obrigatórios em JSON Schema Draft 2020-12', () => {
    expect(files.sort()).toEqual([
      'account.schema.json',
      'category-rule.schema.json',
      'goal.schema.json',
      'home-plan.schema.json',
      'manifest.schema.json',
      'module-registry.schema.json',
      'portfolio.schema.json',
      'settings.schema.json',
      'sync-state.schema.json',
      'transaction.schema.json',
    ]);

    for (const file of files) {
      const content = fs.readFileSync(path.join(SCHEMAS_DIR, file), 'utf8');
      const parsed = JSON.parse(content) as { $schema?: string; $id?: string };
      expect(parsed.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
      expect(parsed.$id).toContain(file);
    }
  });

  it('mantém appVersion do manifest e APP_VERSION sincronizados com package.json', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      version: string;
    };
    const manifest = JSON.parse(
      fs.readFileSync(path.join(SCHEMAS_DIR, 'manifest.schema.json'), 'utf8'),
    ) as ManifestSchema;

    expect(manifest.properties.appVersion.const).toBe(pkg.version);
    expect(APP_VERSION).toBe(pkg.version);
    expect(
      manifest.properties.checkpoints.default.some(
        (cp) => cp.version === pkg.version && cp.tag === `v${pkg.version}`,
      ),
    ).toBe(true);
  });

  it('mantém RELEASE_NOTES sincronizado com o manifesto e sem jargão técnico de código', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(SCHEMAS_DIR, 'manifest.schema.json'), 'utf8'),
    ) as ManifestSchema;

    expect(RELEASE_NOTES[0]?.version).toBe(APP_VERSION);

    const releaseVersions = new Set(RELEASE_NOTES.map((entry) => entry.version));
    for (const cp of manifest.properties.checkpoints.default) {
      expect(releaseVersions.has(cp.version)).toBe(true);
    }

    const forbiddenJargon = [
      '.ts',
      '.tsx',
      '.css',
      'schema',
      'IndexedDB',
      'minhas-financas-sync.json',
      'VITE_',
    ];
    for (const entry of RELEASE_NOTES) {
      const combined = [entry.title, entry.summary, ...entry.changes.map((c) => c.text)].join(' ');
      for (const term of forbiddenJargon) {
        expect(combined.toLowerCase()).not.toContain(term.toLowerCase());
      }
    }
  });
});
