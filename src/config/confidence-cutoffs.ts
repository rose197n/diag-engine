export const CONFIDENCE_CUTOFFS_VERSION = "1.0.0";

export const CONFIDENCE_CUTOFFS = {
  low: {
    jRule: true,
    notReadNearby: true,
    inputsFlagged: true,
  },
  medium: {
    patternChecked: true,
    fullPageRead: true,
    inputsSound: true,
  },
  high: {
    availableInVersion1: false,
    requiresRealBeforeAfterResults: true,
  },
  inputFlags: {
    conversionAbove20Percent: true,
    customerCountBelow10: true,
    visitorsBelow1000: true,
  },
};
