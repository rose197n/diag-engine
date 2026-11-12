export type CurrencyCode = "USD" | "EUR" | "GBP" | "INR" | "AUD" | "CAD";

export interface EngineInput {
  pageSource: "url" | "pasted_text" | "screenshot" | "unknown";
  visitorsPerMonth: number;
  customersPerMonth: number;
  averageRevenuePerCustomer: number;
  currency: CurrencyCode;
  pageCoverage?: "full" | "partial" | "not_read";
  period: "last_30_days" | "custom";
}

export interface EngineInputValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
}
