import * as cheerio from "cheerio";

import type { PageDocument, PageSection } from "../domain/page/PageDocument.js";

const LOW_TEXT_THRESHOLD = 300;
const BLOCK_TAGS = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "li",
  "section",
  "article",
  "main",
  "header",
  "footer",
  "div",
  "label",
  "button",
  "option",
] as const;
const HEADING_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

function cleanText(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/\u00a0/g, " ")
    .trim();
}

function countWords(value: string): number {
  return value.split(/\s+/).filter(Boolean).length;
}

function isHiddenElement($element: cheerio.Cheerio<any>): boolean {
  const style = ($element.attr("style") ?? "").toLowerCase();
  const hidden = $element.attr("hidden") !== undefined;
  const ariaHidden = ($element.attr("aria-hidden") ?? "").toLowerCase() === "true";
  const displayNone = /display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0/i.test(style);

  return hidden || ariaHidden || displayNone;
}

function getBlockNodes($: cheerio.CheerioAPI): cheerio.Cheerio<any>[] {
  const selector = BLOCK_TAGS.join(",");
  const nodes = $("body").find(selector).toArray();

  return nodes
    .filter((element) => {
      const $element = $(element);
      if (isHiddenElement($element)) {
        return false;
      }

      const parentHidden = $element.parents().toArray().some((parent) => isHiddenElement($(parent)));
      if (parentHidden) {
        return false;
      }

      const childBlocks = $element.find(selector).toArray();
      return !childBlocks.some((child) => child !== element);
    })
    .map((element) => $(element));
}

function buildSections($: cheerio.CheerioAPI): PageSection[] {
  const blocks = getBlockNodes($);
  const sections: PageSection[] = [];

  blocks.forEach((element, index) => {
    const rawText = cleanText(element.text());
    if (!rawText) {
      return;
    }

    const tagName = element.get(0)?.tagName?.toLowerCase() ?? "";
    sections.push({
      index: sections.length + 1,
      heading: HEADING_TAGS.has(tagName) ? rawText : undefined,
      content: rawText,
    });
  });

  return sections;
}

function preserveVisibleControlPrompts($: cheerio.CheerioAPI): void {
  $("input, textarea").each((_, element) => {
    const $control = $(element);
    const type = ($control.attr("type") ?? "").toLowerCase();
    if (type === "hidden" || isHiddenElement($control) || $control.parents().toArray().some((parent) => isHiddenElement($(parent)))) {
      return;
    }

    const id = $control.attr("id");
    const hasLabel = $control.parents("label").length > 0 ||
      (id !== undefined && $("label").toArray().some((label) => $(label).attr("for") === id));
    const controlText = [
      ...(!hasLabel ? [$control.attr("placeholder")] : []),
      ...(type === "submit" || type === "button" || type === "reset" ? [$control.attr("value")] : []),
    ].filter((value): value is string => Boolean(value?.trim()));
    const uniqueText = [...new Set(controlText)];

    for (const prompt of uniqueText) {
      $control.before($("<p>").text(prompt));
    }
  });
}

function buildDocumentFromSections(
  sourceUrl: string | undefined,
  title: string,
  sections: PageSection[],
  errors: string[] = [],
): PageDocument {
  const text = sections.map((section) => section.content).join("\n");
  const wordCount = countWords(text);

  return {
    sourceUrl,
    title,
    text,
    sections,
    coverage: wordCount < LOW_TEXT_THRESHOLD ? "not_read" : "full",
    wordCount,
    errors,
  };
}

export function readPageFromText(rawText: string, sourceUrl?: string): PageDocument {
  const cleaned = cleanText(rawText);
  if (!cleaned) {
    return {
      sourceUrl,
      title: "",
      text: "",
      sections: [],
      coverage: "not_read",
      wordCount: 0,
      errors: ["No readable text found in the supplied source."],
    };
  }

  const sections: PageSection[] = [
    {
      index: 1,
      content: cleaned,
    },
  ];

  return buildDocumentFromSections(sourceUrl, "", sections, []);
}

export function readPageFromHtml(html: string, sourceUrl?: string): PageDocument {
  const $ = cheerio.load(html);

  preserveVisibleControlPrompts($);
  $("script, style, noscript, svg, iframe, object, embed, template, input, textarea, img, video, audio, link, meta").remove();

  const title = cleanText($("title").first().text()) || cleanText($("h1").first().text()) || "";
  const sections = buildSections($);

  if (sections.length === 0) {
    return {
      sourceUrl,
      title,
      text: "",
      sections: [],
      coverage: "not_read",
      wordCount: 0,
      errors: ["Page could not be read into visible text blocks."],
    };
  }

  const document = buildDocumentFromSections(sourceUrl, title, sections, []);
  return {
    ...document,
    coverage: document.wordCount < LOW_TEXT_THRESHOLD ? "not_read" : "full",
  };
}

export interface PageReaderOptions {
  fetchImpl?: typeof fetch;
}

export async function readPageFromUrl(
  url: string,
  options: PageReaderOptions = {},
): Promise<PageDocument> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;

  if (!fetchImpl) {
    throw new Error("No fetch implementation is available to read the page URL.");
  }

  const response = await fetchImpl(url, {
    headers: {
      Accept: "text/html,application/xhtml+xml",
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch page: ${response.status} ${response.statusText}`);
  }

  const html = await response.text();
  return readPageFromHtml(html, url);
}
