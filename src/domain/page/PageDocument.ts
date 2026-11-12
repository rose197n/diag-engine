export type PageCoverage = "full" | "partial" | "not_read";

export interface PageSection {
  index: number;
  heading?: string;
  content: string;
}

export interface PageDocument {
  sourceUrl?: string;
  title: string;
  text: string;
  sections: PageSection[];
  coverage: PageCoverage;
  wordCount: number;
  errors: string[];
}
