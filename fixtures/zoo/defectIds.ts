export const DEFECT_IDS = [
  'below-fold-submit',
  'jargon-label',
  'dead-button',
  'silent-form-error',
  'misleading-link',
  'slow-endpoint',
  'tiny-tap-target',
  'hidden-step',
] as const;
export type DefectId = (typeof DEFECT_IDS)[number];
