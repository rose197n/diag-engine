# 1. Core Objective

Find the exact point where the visitor’s decision weakens, identify what caused the hesitation, and specify what the page is missing to move the decision forward.

1. Where?

exact section/line
2. What?

decision break
3. Why?

what is the visitor thinking
4. Missing?

what is absent
5. Fix?

What needs to change in the sequence

**Rule:** If the decision hasn’t actually weakened, there is NO BREAK.

# 2. Decision Sequence

Recognition → Problem → Cost → Consequence → Mechanism → Proof → Desire → CTA

**Rule:** Use this sequence as the diagnostic reference order. Identify where the visitor’s decision weakens or breaks. Do not report a break when the stage is already strong.

# 3. Decision-break definitions

Exactly what counts as a break at each stage

## Decision-Break Rules v1

Purpose: lock exactly what counts as a break, so a tool (or an AI prompt) gives the same answer every time.

**Input:** a page's sections in reading order, top to bottom. **Output:** 2 to 4 breaks. Fewer if the page passes.

**[J]** = needs a human check. Every other rule can be checked by pattern.

## 6 global rules

1. **Evidence or nothing.** A break needs four things: the exact quote, its position in the page order, what the visitor thinks there, and what is missing. If any one is missing, it is not a break.
2. **Reading order.** Judge the page in the order a visitor reads it. "Before" means the visitor has not yet met the needed element.
3. **Every rule can fail.** Each rule has a pass condition. If the page passes, output nothing for that rule.
4. **Unseen is unknown.** Collapsed FAQ answers, videos, images, carousels and anything not read are marked "not read." They are never a break.
5. **One root.** The earliest failed stage is the root. Later failures that depend on it are marked "caused by [root]" and are not new breaks.
6. **Only decision-changing things count.** Typos, design, page length, bold text and price mismatches are not breaks unless they change the visitor's decision.

## How to tag a section

- **Recognition line:** the visitor is the subject, in the present tense, in a specific situation. ("You post. You get views. Nobody buys.")
- **Pain scene:** a moment with an action in it. ("200 likes, mostly from peers. You refresh LinkedIn between client calls.")
- **Cost line:** a number, a time frame, or a concrete loss from staying the same.
- **Consequence line:** says that continuing gets worse or compounds, in the visitor's world (competitors, the market, the habit). A sale deadline or a seat count is the seller's clock. It is not a consequence.
- **Mechanism:** steps or a method the visitor can see, tied to a pain or to the result.
- **Proof:** a result from someone specific, with a start, an end, and a time frame.
- **Result and price:** one result as one number and one time frame, with the price weighed against it.
- **Ask:** a commit button, a form, or a booking link. A nav link is not an ask.

## The chain

Recognition → Pain → Cost → Consequence → Mechanism → Proof → Result and price → Ask

**Order rule.** An element is out of order when it appears before the stage it needs:

- Outcome, product, curriculum, authority, positioning, services or proof need **Recognition** first.
- A commit button needs **a problem line** first.
- The solution section and the price need **a cost line** first.
- Proof needs **Mechanism** first.

**First-screen exception.** The hero headline may state the outcome. It breaks only if the first commit button, or the next section, comes before any recognition line.

"Solution section" means the section that introduces the product, system or services. The hero headline does not count as one.

## The 8 stages

### 1. Recognition

**Job:** the visitor thinks "this is my situation" before any outcome, product or proof.

**1A. Outcome before recognition.** Break when: a product, curriculum, authority, positioning, services or proof section appears before any recognition line. Not a break: a hero outcome, if a recognition line comes before the first commit button and before the next section. Example: "Modules. Frameworks. Psychological patterns. Narrated by Jonathan." with no problem line above it.

**1B. Recognition about others. [J]** Break when: problem lines exist, but none has the visitor as the subject. The visitor can nod without being exposed. Not a break: a line that names what the visitor does or feels, even if it is short. Example: six flaws, all about "most coaches." Or "You're copying trends."

**1C. Story, comparison or positioning before need.** Break when a founder story, differentiation line, or comparison with alternatives appears before any cost line. Not a break: The same content appears after a cost line.

### 2. Pain

**Job:** the visitor sees a moment of the problem, not a label.

**2A. Label, not scene. [J]** Break when: the problem appears only as topics or labels, with no action and no moment. Not a break: any problem line that has an action in it. Example: "Overthinking, procrastination, imposter syndrome" listed as topics.

### 3. Cost

**Job:** before the solution appears, the visitor sees what staying the same costs.

**3A. No cost before the solution.** Break when: between the last problem line and the first solution section, no line carries a cost. Not a break: cost cues inside the problem cards, even without a number. Example of a fail: "The page tells them what the plugin does. It doesn't show what another month without it looks like." Example of a pass: Mentoria's problem cards ("Losing deals to less qualified competitors").

**3B. Cost after the price.** Break when: the price or the primary commit button appears before the first cost line. Not a break: a cost line above the price, anywhere on the page. Example: "Your idea has waited long enough" appears only in the last section, after the price and the FAQ.

### 4. Consequence

**Job:** the visitor sees that staying put gets worse, not that it stays stable.

**4A. Stable problem.** Break when: the problem is described as a current state, and no line says it continues, compounds or worsens. Not a break: a consequence in the visitor's world without a number. Not a consequence: a discount deadline or a seat count.

### 5. Mechanism

**Job:** before the ask, the visitor sees how the result happens.

**5A. Method hidden.** Break when: a result is promised, and no method is visible before the ask. Not a break: a short how-it-works with ordered steps. Example: "The fix is inside the program."

**5B. Steps not linked to pains.** Break when: steps are listed, but nothing says which step ends which pain. Not a break: each step has its pain next to it. Example: a nine-step system under a four-pain loop, with no mapping between them.

**5C. Feature stack dilutes mechanism.** Break when, after the mechanism is established, many features are listed but none are tied to the result. Not a break: Each feature has its result mapped next to it.

### 6. Proof

**Job:** the visitor sees someone like them reach the promised result, after they know how.

**6A. Proof before mechanism.** Break when: results appear before any visible steps. The visitor asks "why did it work for them?" and not "how does this work for me?" Not a break: proof after the steps. Example: "$100K+ client results" above the process.

**6B. Promise and proof don't match.** Break when: the proof measures something other than what the promise says. Not a break: proof of the same thing the promise names. Example: a banner promising leads, with follower counts as the only proof.

**6C. Proof the visitor can't read.** Break when: a result has no start state, no unit, or no time frame. Or the person is nothing like the visitor. Not a break: a result with a start, an end, a unit and a time frame. Example: "0 to 350k at launch," with no unit.

**6D. Small number shown too early. [J]** Break when: a small count appears before the visitor has recognition or a mechanism, so it reads as low adoption. Not a break: the same count after trust is built. Example: "8 members" in the first screens.

### 7. Result and price

**Job:** the visitor sees one result, and the price weighed against that result.

**7A. Result is not one number and one time frame.** Break when: the main result is vague, or has no unit or time frame. Not a break: one number with one time frame. Example: "10x" is never defined.

**7B. Price weighed against the wrong thing.** Break when: the price sits next to alternatives, or next to nothing. Or credits, tiers or levels are never turned into results. Not a break: the price beside what one result is worth. Examples: "$197 vs $197." Six months priced against two days of workshops. "170 credits," never translated into comments or posts. Example of a pass: "Say 1 client is worth €2,000" beside the price.

### 8. Ask

**Job:** one clear next step, after the decision is earned, with the step after the click known.

**8A. Ask before the problem.** Break when: the first commit button appears before any problem line. Not a break: a nav link, or a secondary link. Example: "Book your strategy interview" before the visitor sees themselves in the problem.

**8B. Choice with no rule.** Break when: two or more paths exist (tiers, services, buttons, booking methods) and nothing says "if X, choose Y." Not a break: paths with a rule next to each. Example: three pricing tiers with overlapping deliverables. Or a DM option and a Featured link side by side.

**8C. Unknown after the click.** Break when: the step after the click is not stated: time, what comes back, cost or commitment. Not a break: "I reply within 24 hours. The first call is 30 minutes and free."

**8D. Form asks what the page never answered.** Break when: the form asks the visitor for an outcome or a struggle the page never showed. Not a break: a form that only asks for contact details. Example: "What does success look like in the next 3 months?" before any member shows one.

**8E. Commitment before value.** Break when a login, signup, or payment is required before the visitor gets enough value. Not a break: A gate appears after a real sample of value is delivered.

## What never counts as a break

- Typos and grammar.
- Design, colour and layout.
- A long page.
- Bold or emphasis choices.
- A price mismatch that doesn't change the decision.
- A discount timer.
- An early nav button.
- Anything marked "not read."

## Output format for each break

- **Rule ID** (for example 3A) and **stage**
- **Quote:** the exact line
- **Position:** the section number in reading order
- **They think now:** the visitor's thought at that line
- **They need to think:** the thought the page should produce
- **Missing:** what is not on the page
- **Root or caused by:** the root break, or which root caused this one

Order the breaks by position, earliest first. The earliest is the root.

1. **Who tags sections?**

→ **AI first, then human checks.** ✅
2. **Maximum breaks?**

→ **Maximum 4 breaks. Fewer if the page passes.** ✅
3. **[J] rules ka kya karna hai?**

→ **AI says “Possible break — human check required.”** ✅

# 4. Diagnostic Output Format

For each break, return exactly:

- Rule ID + Stage
- Exact Quote
- Position
- They think now
- They need to think
- Missing
- Root / Caused by

Output only 2-4 highest-impact breaks, ordered earliest → latest.

If fewer breaks exist, return fewer. If no meaningful break exists, return: “No significant decision breaks found.”

# 5. Priority / Ranking Logic

Rank breaks by decision impact, not visibility. Calculate the Priority Score (1–10) based on these four factors:

1. How much of the decision sequence it affects.
2. How strong a hesitation it creates.
3. How many downstream stages it disrupts.
4. Whether it directly blocks the final CTA.

Priority Score: 1-10

- 9–10: Critical — Directly weakens the decision or blocks the CTA.
- 7–8: High — Materially reduces decision momentum.
- 4–6: Medium — Noticeable, but not decisive on its own.
- 1–3: Low — Minor impact.

Ranking rule: Impact first → root break → earlier break if impact is similar.

# 6. Root-Cause Logic

Goal: Identify the earliest break that causes later decision weaknesses.

- Find the earliest failed stage in the decision sequence.
- Test whether later breaks would still exist if the earlier break were fixed.
- If yes → it is a separate break.
- If no → mark it as "Caused by [Root Break]".
- Do not report multiple symptoms as separate root breaks.

Rule:

- Earliest causal break = Root.
- Later dependent breaks = Caused by Root.
- Independent breaks = Separate breaks.

Example Output:

- Root Break: 3A (No cost before the solution)
- Caused by Root: 4A (Stable problem) — Because the page never introduced a cost, the visitor never feels that staying put is getting worse. Fixing 3A would naturally fix 4A.

# 7. Elite-vs-Generic Standard

A DIAG-level insight must pass all 7 criteria. If it fails even one, do not output it:

1. Identify the exact decision break, not a general weakness.
2. Quote the specific evidence causing it.
3. Explain the visitor’s internal thought at that moment.
4. Identify what is missing from the decision sequence.
5. Explain why that missing element weakens the decision.
6. Show the causal relationship to the next stage.
7. Recommend a sequence-level correction, not just a copy/design change.

The Test: If the insight could apply to almost any landing page without changing the diagnosis (e.g., "Your CTA needs to be stronger"), it is not DIAG-level. Reject it.

# **8. Validation / Calibration Set**

Use these real pages as benchmark pages for DIAG AI.

For each page, compare the AI diagnosis against the gold-standard diagnosis below.

The AI does **not** need to reproduce the wording exactly. It must identify the same underlying decision break, evidence, missing decision element, causal logic, and approximate priority.

**1. Sollo — [gosollo.com](http://gosollo.com)**

**Gold-standard breaks:**

**Break 1 — Proof Before Meaning / Mechanism**

- **Evidence:** Proof appears before the visitor understands why the result should apply to them.
- **Visitor thought:** “Impressive, but why would this work for me?”
- **Missing element:** Meaning / mechanism connecting the result to the visitor’s situation.
- **Effect:** Proof becomes impressive but difficult to apply personally.

**Break 2 — AI Interaction → Login Gate**

- **Evidence:** The visitor engages with the product, then is asked to log in before enough value is earned.
- **Visitor thought:** “Why do I need to commit before getting the value?”
- **Missing element:** Sufficient value before the commitment ask.
- **Effect:** The visitor encounters commitment friction before the product has earned enough trust.

**Priority:** 9/10

**2. Checkout Champ**

**Gold-standard break:**

**Break 1 — Mechanism Becomes a Feature Stack**

- **Evidence:** The page explains many features after establishing the core mechanism.
- **Visitor thought:** “I understand what exists, but how does all of this connect to the result?”
- **Missing element:** A clear causal relationship between the mechanism and desired outcome.
- **Effect:** The central mechanism becomes diluted by feature information.

**Priority:** 8/10

**Calibration note:**

Do **not** flag proof as the primary break merely because proof exists later. The mechanism precedes proof.

**3. IndieClash**

**Gold-standard break:**

**Break 1 — Recognition / Cost Before Solution**

- **Evidence:** The page explains the platform and its features before making the cost of being invisible / undiscovered feel significant.
- **Visitor thought:** “Interesting platform.”
- **Missing element:** A felt reason to solve the problem now.
- **Effect:** The visitor understands the solution before deciding the problem is urgent enough to solve.

**Priority:** 8/10

**4. Founders Wing**

**Gold-standard breaks:**

**Break 1 — 3B: Cost After Price**

- **Evidence:** “Your idea has waited long enough” appears only after the price / later section.
- **Visitor thought:** “Is this worth the price?”
- **Missing element:** Cost of delay before price evaluation.
- **Effect:** The visitor evaluates the price before feeling what waiting costs.

**Break 2 — 7B: Price Weighed Against the Wrong Thing**

- **Evidence:** Price is compared against workshops / alternatives rather than a concrete customer result.
- **Visitor thought:** “Is this worth the price compared with these alternatives?”
- **Missing element:** A concrete outcome against which the price can be evaluated.
- **Effect:** Price is evaluated as an expense instead of against the value of the desired result.

**Priority:** 8–9/10

**5. Mentoria**

**Gold-standard diagnosis:**

**PASS — 3A: Cost**

- **Evidence:** Problem cards contain concrete cost cues such as losing deals to less-qualified competitors.
- **Decision element present:** The visitor is shown what the problem is costing them.
- **Effect:** Cost is already established before the solution.

**Calibration rule:**

Do **not** flag “no cost before solution.”

**Calibration purpose:**

This is a **PASS example for Cost**. The AI must learn not to invent a break where the required decision element already exists.

**6. Bazzly**

**Gold-standard break:**

**Break 1 — 7B: Price / Value Translation**

- **Evidence:** “170 credits” is presented without translating those credits into meaningful results.
- **Visitor thought:** “What do 170 credits actually mean for me?”
- **Missing element:** A concrete result or outcome that gives the price meaning.
- **Effect:** The visitor cannot properly weigh the price against a meaningful outcome.

**Priority:** 7/10

**7. Obvious Yes**

**Gold-standard break:**

**Break 1 — 5B: Steps Not Linked to Pains**

- **Evidence:** Nine steps are presented, but the page does not clearly map those steps to the visitor’s specific pains.
- **Visitor thought:** “How do these steps solve my particular problem?”
- **Missing element:** A direct pain → step → outcome connection.
- **Effect:** The process is understandable, but its relevance to the visitor remains unclear.

**Priority:** 8/10

**8. Djordan Media**

**Gold-standard break:**

**Break 1 — 6A: Proof Before Mechanism**

- **Evidence:** “30% ROI” / “45% revenue” appears before the visitor understands how the result is produced.
- **Visitor thought:** “Why did it work for him?”
- **Missing element:** The mechanism explaining how the result becomes achievable.
- **Effect:** Proof becomes a result to admire rather than evidence the visitor can apply.

**Priority:** 8/10

**9. Expression Archive**

**Gold-standard breaks:**

**Break 1 — 3A: Solution Before Cost**

- **Evidence:** The plugin is explained before the visitor feels what the current workflow is costing them.
- **Visitor thought:** “Useful, but I can probably keep doing this for now.”
- **Missing element:** Cost of continuing the current workflow.
- **Effect:** The comparison becomes **$19 vs doing nothing** instead of **$19 vs the cost of continuing the workflow**.

**Break 2 — 4A: Waiting Still Feels Free**

- **Evidence:** The page explains what the plugin does but does not make another month of rebuilding effects feel costly.
- **Visitor thought:** “I’ll grab it later.”
- **Missing element:** Consequence of delaying the purchase.
- **Effect:** Doing nothing remains psychologically free, so the visitor postpones.

**Core diagnosis:**

The visitor compares **$19 vs doing nothing**, instead of **$19 vs the cost of continuing the current workflow**.

**Priority:** 8–9/10

**10. S_TIER Content**

**Gold-standard diagnosis:**

Use the existing DIAG decision-break map as the benchmark diagnosis.

**Calibration purpose:**

Test whether the AI can reproduce a previously established DIAG diagnosis rather than generate a new generic CRO interpretation.

**11. Fitness Coaching Page**

**Gold-standard break:**

**Break 1 — 4A: Consequence**

- **Evidence:** The page successfully explains what happens after joining but does not make clear what happens if the visitor continues doing nothing.
- **Visitor thought:** “This could help. I can deal with it later.”
- **Missing element:** The consequence of staying in the current state.
- **Effect:** Waiting feels safe.

**Core diagnosis:**

The page sells the solution without making the cost of another six months impossible to ignore.

**Priority:** 8/10

**12. The Flint Mind Masterclass**

**Gold-standard breaks:**

**Break 1 — 1A: Product Description Before Recognition**

- **Evidence:** “Modules. Frameworks. Psychological patterns. Narrated by Jonathan.”
- **Visitor thought:** “Interesting, but is this actually about my situation?”
- **Missing element:** Personal recognition before product information.
- **Effect:** Product information is processed as information rather than relief.

**Break 2 — 3A: What’s Inside Before Consequence**

- **Evidence:** Topics such as overthinking, procrastination and imposter syndrome are named before the cost of carrying those patterns another month is established.
- **Visitor thought:** “Those are problems I have, but I can deal with them later.”
- **Missing element:** The consequence of continuing the current pattern.
- **Effect:** The page creates intellectual interest without sufficient decision urgency.

**Break 3 — Positioning Before Need**

- **Evidence:** “Instead of offering motivational shortcuts, the masterclass provides a framework…”
- **Visitor thought:** “This is another option.”
- **Missing element:** Recognition that the problem is worth solving before comparing solutions.
- **Effect:** Positioning is evaluated before the visitor has accepted the need for a solution.

**Break 4 — 6D: Small Number Shown Too Early**

- **Evidence:** “8 members” appears before sufficient trust is established.
- **Visitor thought:** “Only 8 people joined?”
- **Missing element:** Enough belief / trust for the number to function as positive social proof.
- **Effect:** Weak proof can be interpreted as low adoption rather than validation.

**Calibration purpose:**

Tests recognition, consequence, positioning and early proof simultaneously.

**13. DaVinci Editing Course**

**Gold-standard breaks:**

**Break 1 — 1B: Recognition Is External**

- **Evidence:** “What’s Holding You Back: Paying for courses / Watching tutorials / Scrolling Instagram.”
- **Visitor thought:** “Yeah, that’s true.”
- **Missing element:** An internal realization that exposes the visitor’s personal situation.
- **Effect:** The visitor agrees with the diagnosis without feeling personally exposed.

**Break 2 — 3A: What’s Inside Before Necessity**

- **Evidence:** Curriculum appears before the visitor feels why continuing the current learning pattern is costly.
- **Visitor thought:** “That’s a lot of content. Maybe later.”
- **Missing element:** Necessity before curriculum.
- **Effect:** The course feels comprehensive rather than necessary.

**Break 3 — Story Before Necessity**

- **Evidence:** Founder/story material appears before the visitor has decided that doing nothing is no longer acceptable.
- **Visitor thought:** “Interesting story, but why do I need this?”
- **Missing element:** A felt need before story and differentiation.
- **Effect:** Story becomes something to scan rather than something that moves the decision.

**Priority:** 8/10

**14. Content Creation / AI Course**

**Gold-standard breaks:**

**Break 1 — 1A: Outcome Before Recognition**

- **Evidence:** “Learn Content Creation as a Skill and Use AI as Your Weapon.”
- **Visitor thought:** “Interesting, but is this actually my problem?”
- **Missing element:** Recognition of the visitor’s current situation.
- **Effect:** The outcome is evaluated before the visitor sees themselves in the problem.

**Break 2 — 3A: Cost Not Compounded**

- **Evidence:** Outcome / aspiration appears before the cost of another month of ineffective posting is established.
- **Visitor thought:** “That sounds useful. I can do it later.”
- **Missing element:** Cost of continuing the current state.
- **Effect:** The offer feels optional rather than necessary.

**Break 3 — 6A: Proof Before Mechanism**

- **Evidence:** Client results appear before the visitor understands how those results become achievable.
- **Visitor thought:** “Why did it work for them?”
- **Missing element:** Mechanism connecting the process to the result.
- **Effect:** Proof becomes a highlight rather than a bridge.

**Priority:** 8/10

**15. Viral Editing Course**

**Gold-standard breaks:**

**Break 1 — 1A: Outcome Before Recognition**

- **Evidence:** “Master 2026 Viral Editing Styles…”
- **Visitor thought:** “Interesting, but is this about my current situation?”
- **Missing element:** Recognition of the visitor’s current problem.
- **Effect:** The outcome is filed as optional before personal relevance is established.

**Break 2 — 6A: Proof Before Mechanism**

- **Evidence:** “First month at $3000!!” appears before the mechanism.
- **Visitor thought:** “Why did it work for them?”
- **Missing element:** How the result becomes achievable.
- **Effect:** Proof becomes a highlight rather than a bridge.

**Break 3 — 3B / 7B: Price Before Cost**

- **Evidence:** “$4997 → $97/month” appears before the cost of waiting has compounded.
- **Visitor thought:** “Is $97 worth it? Maybe later.”
- **Missing element:** Cost of continuing without the solution.
- **Effect:** The visitor compares **$97 vs doing nothing** instead of **$97 vs the cost of another month without the solution**.

**Priority:** 8–9/10

**16. High-Paying Clients / Strategy Interview Page**

**Gold-standard breaks:**

**Break 1 — 1A: Outcome Before Recognition**

- **Evidence:** “Get high-paying clients… go viral in 2 hours.”
- **Visitor thought:** “Big claim. Maybe later.”
- **Missing element:** Recognition of the visitor’s current situation.
- **Effect:** The claim gets judged before the visitor enters the problem.

**Break 2 — 8A: Ask Before the Decision Is Earned**

- **Evidence:** “Book your strategy interview” appears before recognition, problem, cost and consequence are established.
- **Visitor thought:** “Is this even for me? What’s actually wrong?”
- **Missing element:** Sufficient decision context before the commitment ask.
- **Effect:** The page moves from **Claim → Commit** while the visitor is still deciding whether the problem applies to them.

**Core diagnosis:**

The page asks for commitment while the visitor is still asking: **“Is this even for me?”**

**Priority:** 9/10

**17. Study Planner**

**Gold-standard breaks:**

**Break 1 — 1A: Recognition**

- **Evidence:** Hero: “Study smarter. Plan better.”
- **Visitor thought:** “This looks useful.”
- **Missing element:** Recognition of the visitor’s specific current study problem.
- **Effect:** The visitor understands the promise without seeing why they need it now.

**Break 2 — 3A: Cost**

- **Evidence:** The page explains MIT prioritization, multi-day scheduling and smart breaks without making another cram cycle feel costly.
- **Visitor thought:** “I’ll try it when I need it.”
- **Missing element:** Cost of continuing the current study pattern.
- **Effect:** The planner feels useful but optional.

**Break 3 — 4A: Consequence**

- **Evidence:** The page does not make the consequence of continuing the current study pattern clear.
- **Visitor thought:** “This looks useful. I’ll try it when I need it.”
- **Missing element:** A concrete consequence of not changing the current behavior.
- **Effect:** Waiting feels safe.

**Core diagnosis:**

The page mentions overwhelm and cramming, but does not make the cost feel real before introducing the planner.

The visitor can understand what the planner does without feeling:

“If I don’t plan tonight, tomorrow is another cram.”

**Priority:** 8/10

**18. S_TIER Content / Founder Services Page**

**Gold-standard breaks:**

**Break 1 — Decision Architecture / Multiple Entry Points**

- **Evidence:** Current sequence: Identity → CTA → Credibility → Core → Challenge → Credibility → Coach → Transformation → 8 Services → Biography → Beliefs → Audience → Methodology → Discovery → 8 services again → Deep service pages → Proof / Case Study → More CTAs → Resources → Discovery.
- **Visitor thought:** “Which one am I supposed to choose?”
- **Missing element:** One clear problem → solution path before the visitor is asked to navigate multiple services.
- **Effect:** Qualified visitors keep navigating instead of deciding.

**Core diagnosis:**

The gap is not credibility. It is **decision architecture**.

The page effectively says:

“Eight ways in. Pick the depth that fits where your business is right now.”

Instead of:

“This is exactly the problem I need Suresh to fix.”

If that question remains unresolved, the visitor can understand the credibility and services while still leaving without knowing which problem to solve first.

## **Calibration Rule**

Do not expect the AI to reproduce every human interpretation word-for-word.

The AI passes calibration when it correctly identifies:

1. The same root break **or a causally equivalent root break**
2. The same rule / stage
3. The same page evidence
4. A materially equivalent visitor thought
5. The same missing decision element
6. A similar priority score

Use disagreements to refine the rules, not to force the AI to copy the wording.

**Important calibration requirements**

The AI should **not**:

- Copy the gold-standard wording blindly.
- Flag an element merely because it exists on the page.
- Treat every symptom as an independent root break.
- Penalize a page for a decision element that is already adequately established.
- Generate generic CRO advice that could apply to almost any page.
- Treat different wording as a different diagnosis when the underlying causal break is equivalent.

The AI should:

- Identify the earliest causal break.
- Separate root breaks from downstream symptoms.
- Use page-specific evidence.
- Explain the visitor’s likely decision state.
- Identify the missing decision element.
- Explain how the break affects the next stage.
- Recommend a sequence-level correction.
- Assign a priority based on decision impact.

**Target:** 10–20 benchmark pages before public launch.

# 9. Free vs Paid Output Boundary

## 1. Founder enters URL

**↓**

## 2. AI scans the page

**↓**

## 3. AI shows Free Diagnosis

- Top 2–3 decision breaks
- Exact Quote
- Position
- They think now
- They need to think
- Priority score /10

**↓**

## 4. Bridge to business impact

These aren’t just [Numbers] breaks. Together, they explain why your visitors can leave without feeling the need to act.

**↓**

## 5. Ask permission

Want me to estimate what these breaks could be costing you?

→ See My Estimated Cost

1. **How many visitors does this page get per month?**
2. **How many customers does it currently generate per month?**
3. **What is the average revenue per customer?**

**↓**

## 6. Calculate Estimated Revenue at Risk

Example input:

- Monthly visitors: 10,000
- Monthly customers: 100
- Average revenue / customer: $500

Current revenue per 1,000 visitors:

100 customers / 10,000 visitors = 1% conversion

→ 10 customers / 1,000 visitors

→ $5,000 revenue / 1,000 visitors

AI then estimate the impact of each identified break.

**↓**

## 7. Show the Number Next to Each Break

You already identified:

Break #1: Proof Before Mechanism

Priority: 9/10

Estimated revenue at risk: $1,000-$1,500 / 1,000 visitors

Break #2: Cost Comes Too Late

Priority: 8/10

Estimated revenue at risk: $500-$1,000 / 1,000 visitors

**↓**

## 8. Bridge to Offer

Now you can see not just where the decision breaks, but what those breaks could be costing you.

Want the exact decision sequence I’d use to fix these breaks?

Unlock the $49 Sequence →
