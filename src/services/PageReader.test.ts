import assert from "node:assert/strict";
import test from "node:test";

import { readPageFromHtml, readPageFromText, readPageFromUrl } from "./PageReader.js";

test("readPageFromHtml keeps visible text in reading order and strips hidden content", () => {
  const html = `
    <html>
      <head><title>Visible Page Example</title></head>
      <body>
        <script>window.shouldNotAppear();</script>
        <header>
          <h1>Build the right offer</h1>
        </header>
        <main>
          <section>
            <h2>Recognition</h2>
            <p>You post. You get views. Nobody buys. That is exactly the kind of situation that feels familiar to creators who keep publishing without a clear buying path. The problem is not posting itself. The problem is that the offer is invisible, and the visitor cannot connect the work to the result they want.</p>
            <p>Many people will nod at the issue and still hesitate because they have not yet seen a clear reason to switch paths. The real decision is not whether the content is good. The real decision is whether the current approach is costing them more than the intended change.</p>
            <p>A visitor who is trying to grow an audience does not need another motivational quote. They need a page that explains why the current rhythm is failing and why the next step is different enough to matter.</p>
          </section>
          <div style="display:none">This should not be read.</div>
          <section>
            <p>Costs compound when you keep doing nothing, because each week without a clear decision creates a bigger gap between the current output and the result the visitor actually wants. More content arrives, but still nothing is converting into revenue, and the page keeps feeling like another option instead of a necessary next step.</p>
            <p>A visitor who feels stuck is not looking for more inspiration. They are looking for a reason to believe the next step will change the outcome, and that belief only arrives when the cost of waiting becomes clear.</p>
            <p>The page must make the tradeoff visible. If the current path keeps producing views without revenue, that is not a harmless rhythm. It is a choice to keep paying the same cost each week while expecting a different outcome.</p>
          </section>
          <section>
            <p>This is the kind of page that must make the reader feel the cost of delay before they reach the ask. The visible text needs to tell them why this moment matters and what they are missing by continuing as they are.</p>
            <p>By the time the offer appears, the visitor should already feel that doing nothing is no longer neutral. The page should explain the consequence of delay, the mechanism behind the fix, and why this moment matters enough to act.</p>
            <p>Once the problem is clear and the cost is visible, the page can ask for the next step without sounding pushy. The structure should move from recognition into tension, then into a believable path to change.</p>
          </section>
        </main>
      </body>
    </html>
  `;

  const doc = readPageFromHtml(html, "https://example.com/test");

  assert.equal(doc.title, "Visible Page Example");
  assert.equal(doc.coverage, "full");
  assert.equal(doc.sections[0].content, "Build the right offer");
  assert.equal(doc.sections[1].content, "Recognition");
  assert.equal(
    doc.sections[2].content.includes("You post. You get views. Nobody buys."),
    true,
  );
  assert.equal(
    doc.sections[3].content.includes("Many people will nod at the issue"),
    true,
  );
  assert.equal(doc.text.includes("window.shouldNotAppear"), false);
  assert.equal(doc.text.includes("This should not be read."), false);
});

test("readPageFromHtml preserves visible CTAs and form prompts without reading control values", () => {
  const doc = readPageFromHtml(`
    <main>
      <form>
        <label for="goal">What does success look like in the next 3 months?</label>
        <input id="goal" placeholder="Your goal" value="private input value">
        <textarea placeholder="What are you struggling with?">private textarea value</textarea>
        <button>Book a strategy call</button>
        <input type="submit" value="Submit application">
        <select><option>Starter</option><option>Pro</option></select>
      </form>
    </main>
  `);

  assert.ok(doc.text.includes("What does success look like in the next 3 months?"));
  assert.ok(doc.text.includes("What are you struggling with?"));
  assert.ok(doc.text.includes("Book a strategy call"));
  assert.ok(doc.text.includes("Submit application"));
  assert.ok(doc.text.includes("Starter"));
  assert.ok(doc.text.includes("Pro"));
  assert.ok(!doc.text.includes("private input value"));
  assert.ok(!doc.text.includes("private textarea value"));
});

test("readPageFromText returns a document with not_read coverage when content is too short", () => {
  const doc = readPageFromText("Too short", "https://example.com/short");

  assert.equal(doc.coverage, "not_read");
  assert.equal(doc.wordCount, 2);
  assert.equal(doc.sections.length, 1);
  assert.equal(doc.sections[0].content, "Too short");
});

test("readPageFromUrl reads HTML from a fetch response and preserves the URL", async () => {
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    statusText: "OK",
    text: async () => `
      <html>
        <head><title>Fetch passes</title></head>
        <body>
          <h1>Fetch passes</h1>
          <p>This is a longer page with enough visible text to qualify as fully readable content. It explains the problem, the cost of staying the same, and why the visitor would want to keep reading before deciding whether the offer fits. The sequence here is meant to look like a real landing page block with clear reading order and visible, non-hidden text that a page reader can extract.</p>
          <p>Each section in the page should appear in the order the visitor reads it. The reader must ignore scripts, styles, and hidden text while keeping the meaningful content in place. This makes the page document structured and ready for the next phase without mixing in diagnosis logic or scoring.</p>
          <p>When the content is complete enough, the coverage flag remains full. If it drops below the threshold, the page is marked as not_read and the system can request a better text source instead of guessing.</p>
          <p>The page also needs to preserve the heading, the sequence, and the visible narrative. All of this matters because the reader wants a clear path from recognition to tension to action, and the document should reflect that structure without injecting assumptions or speculative conclusions.</p>
          <p>That is why the page reader must stay simple. It should not decide what the audience feels, and it should not invent a diagnosis. It only needs to make the visible content structured, readable, and ordered correctly so the next phase can examine the decision sequence.</p>
          <p>In other words, the page reader is a structural step. It transforms visible HTML into a normalized document so the next system can evaluate stage order, cost signals, and missing decision elements with far less noise and far fewer false reads. The content must be honest, ordered, and complete enough for the next level of reasoning to proceed.</p>
          <p>Because a page can easily hide portions behind scripts, collapsed areas, or decorative layers, the reader must strip those sources before building the final document. That keeps the result honest and protects the engine from reading things that do not actually communicate value to a human visitor.</p>
        </body>
      </html>
    `,
  }) as Response;

  const doc = await readPageFromUrl("https://example.com/fetch", { fetchImpl });

  assert.equal(doc.sourceUrl, "https://example.com/fetch");
  assert.equal(doc.coverage, "full");
  assert.equal(doc.title, "Fetch passes");
  assert.equal(doc.sections[0].content, "Fetch passes");
  assert.equal(doc.sections[1].content.includes("This is a longer page with enough visible text"), true);
});
