import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node18',
  platform: 'node',
  clean: true,
  // googleapis is huge and ships its own types; keep all deps external and
  // resolved from node_modules at runtime rather than bundled into dist.
  banner: {
    js: '#!/usr/bin/env node',
  },
});
