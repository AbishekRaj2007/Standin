import sharp from 'sharp';
import type { Sight } from '../agent/run.js';

/**
 * Downscaled sight (PLAN.md 4.4): the persona sees the screenshot shrunk by its
 * reading scale, so small text blurs. Full resolution is still saved to shots/.
 */
export const downscaledSight: Sight = {
  async shrink(png, scale) {
    const meta = await sharp(png).metadata();
    const w = meta.width ?? 1;
    const h = meta.height ?? 1;
    if (scale >= 1) return { png, width: w, height: h };
    const width = Math.max(1, Math.round(w * scale));
    const height = Math.max(1, Math.round(h * scale));
    const out = await sharp(png).resize(width, height, { kernel: 'lanczos3' }).png().toBuffer();
    return { png: out, width, height };
  },
};
