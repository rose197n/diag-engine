export type { PageCoverage, PageDocument, PageSection } from "../domain/page/PageDocument.js";
export { readPageFromHtml, readPageFromText, readPageFromUrl } from "./PageReader.js";

export function scanPageInReadingOrder(rawSections: string[]): Array<{ index: number; content: string }> {
  return rawSections.map((content, index) => ({
    index: index + 1,
    content,
  }));
}
