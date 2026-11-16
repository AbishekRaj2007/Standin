import type { DeviceProfile } from '../../src/types/index.js';

export const desktop: DeviceProfile = {
  name: 'desktop',
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  isMobile: false,
  hasTouch: false,
};

export const phone: DeviceProfile = {
  name: 'phone',
  viewport: { width: 375, height: 667 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
