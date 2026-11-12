export const DEPENDENCY_TABLE_VERSION = "1.0.0";

export const DEPENDENCY_TABLE = {
  root: {
    "4A": ["3A"],
    "8A": ["1A"],
    "6A": ["5A"],
  },
  independent: ["3B", "7B"],
} as const;
