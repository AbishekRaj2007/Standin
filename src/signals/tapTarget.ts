import type { Detector } from './types.js';
import { signal, steps } from './types.js';

export const MIN_TAP_PX = 44;

/** A tapped element under 44 px on a mobile profile (A5). */
export const detectSmallTapTarget: Detector = (events) =>
  steps(events).flatMap((s) => {
    const el = s.measurements.element;
    if (!s.measurements.isMobile || s.output.action.type !== 'click' || !el) return [];
    if (Math.min(el.width, el.height) >= MIN_TAP_PX) return [];
    return [
      signal(
        s,
        'small_tap_target',
        `tapped element is ${el.width}x${el.height} px (under ${MIN_TAP_PX})`,
      ),
    ];
  });
