import path from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // Standin drives a real browser and resizes images with native code: load
  // these from node_modules at runtime instead of bundling them.
  serverExternalPackages: [
    'standin',
    'playwright',
    'playwright-core',
    'sharp',
    '@anthropic-ai/sdk',
  ],
  // The workspace root, so file tracing finds the linked standin package.
  outputFileTracingRoot: path.resolve(import.meta.dirname, '..'),
  poweredByHeader: false,
};

export default config;
