import assert from "node:assert/strict";
import test from "node:test";

import { DECISION_SEQUENCE } from "../domain/diagnosis/DecisionSequence.js";
import type { PageDocument } from "../domain/page/PageDocument.js";
import { findDecisionBreakCandidates } from "./BreakFinder.js";
import { tagPageDocument } from "./SectionTagger.js";

// Exercise the real BreakFinder boundary, including the unchanged Cost window,
// rather than asserting dictionary tags or mirroring the parser's branches.
function detect(contents: string[]) {
  const page: PageDocument = {
    title: "3A structural adversarial suite",
    text: contents.join("\n"),
    coverage: "full",
    errors: [],
    wordCount: contents.join(" ").split(/\s+/).length,
    sections: contents.map((content, index) => ({ index: index + 1, content })),
  };
  const tagged = tagPageDocument(page);
  return { page, tagged, breaks: findDecisionBreakCandidates(page, tagged, ["3A"]) };
}

const categories: Record<string, { introduces: string[]; mentions: string[] }> = {
  "mandatory final evidence chain": {
    introduces: [
      "Our founder says, ‘We use a three-step framework.’",
      '"We use a three-step framework," our founder says.',
      '"We use a practical framework," says our founder.',
      '"We use a framework. We offer a course," our company’s founder explains.',
      'Our founder says, "Our engineer reports, ‘We use a framework.’"',
      "Although a client uses our program, our system filters messages.",
      "Before a customer opens our program, our platform backs up records.",
      "While a founder uses a tool, our system processes orders.",
      "Our system has been filtering messages.",
      "Our platform will have been processing orders.",
      "Our platform is tracking conversations.",
      "Messages are filtered by our system.",
      "Records are processed by our platform.",
      "A practical framework is used by our team.",
      "A three-step framework is applied by our company.",
      "Step 1: Our system filters messages.",
      "Phase 2: Our platform automates follow-up.",
      "Use our framework to qualify leads.",
      "Our company’s platform filters messages.",
      'A client says, "Your system filters messages."',
      "Our program includes a fee and a practical framework.",
      "Our system is built around a practical framework.",
      "Our program was replaced by a platform. Our system filters messages.",
      "A client uses our program. Our platform automates follow-up.",
      "Our program provides storage.",
      "We offer a storage platform.",
    ],
    mentions: [
      "Step 1: enter your email address.",
      "Phase 2: provide your phone number.",
      'A client says, "Step 1: I joined your program."',
      "Our program. Step 1: continue.",
      "A framework. $497. Three awards.",
      "Our program uses.",
      "Our system automates.",
      "Our program is.",
      "Our program works.",
      "A system filters messages.",
      "Someone’s system filters messages.",
      "Acme’s platform filters messages.",
      "A client’s platform filters messages.",
      "Our customer’s system automates follow-up.",
      "A competitor’s system filters messages.",
      'A client says, "Our system filters messages."',
      '"We use a framework," a customer says.',
      '"We use a framework," a founder says.',
      '"We use a framework."',
      'Our founder says, "A client reports, ‘We use a framework.’"',
      'Our founder says, "We use a framework," a customer says.',
      "We use a client’s framework.",
      "We offer a competitor’s platform.",
      "Use a client’s framework.",
      "Use a framework.",
      "Our program received praise from industry leaders.",
      "Our platform received endorsements from customers.",
      "Our program increased revenue by 42%.",
      "Our program increased revenue.",
      "Our platform generated revenue.",
      "We offer discounts for our program.",
      "We use stories about our program.",
      "Our program delivers results.",
      "A member states our program with support delivers outcomes.",
      "Our program provides endorsements.",
      "Our program costs $497.",
      "Our program includes a mandatory registration fee.",
      "Our system was replaced by another platform.",
      "Our program was used by a client.",
      "Our system was used to process documents by a customer.",
      "We asked a client to use our framework.",
      "Our program’s students use a platform.",
      "Our program, whose students use a platform, has many alumni.",
      'A client says, "We use a framework." Our program costs $497.',
      "The use of our program by a client.",
    ],
  },
  // These former positives relied on unresolved context or direct shortcuts.
  "unresolved final-gate context": {
    introduces: [
      "Use and maintain our three-step framework.",
      "Offer and deliver our guided course.",
      "Our program works with our platform.",
      "Our young, privately held agency’s platform maps workflows.",
    ],
    mentions: [
      "We explain, ‘We use our clients’ framework.’",
      "Our program with support works smoothly.",
      "Use a mix of services.",
      "Their talented local teachers’ system is a managed platform.",
      "The young, privately held agency's platform maps workflows.",
      "North Star’s program works with your existing tools.",
      "Works with our platform.",
      "Use and maintain a three-step framework.",
      "Use, maintain and apply a three-step framework.",
      "Use and consistently maintain a practical system.",
      "Offer and deliver a guided course.",
    ],
  },
  "coordinated argument roles": {
    introduces: [
      "Our program includes an enrollment fee and a practical framework.",
      "Our course includes a registration fee and three guided modules.",
      "Our program includes a fee, coaching, and a framework.",
      "Our program consists of an enrollment fee and a practical framework.",
      "Our program includes a practical framework and an enrollment fee.",
      "We use a notebook and a three-step framework.",
      "Our program includes a fee and a framework that maps workflows.",
    ],
    mentions: [
      "Our program includes an enrollment fee and three testimonials.",
      "Our program includes three testimonials and a registration fee.",
      "A client uses a notebook and our program.",
    ],
  },
  "particle predicate arguments": {
    introduces: [
      "Our platform follows up with leads.",
      "Our system looks up customer records.",
      "Our platform backs up customer records.",
      "Our system sets up workflows.",
      "Our platforms follow up with leads.",
      "A customer says our platform follows up with leads.",
    ],
    mentions: [
      "A client follows up with leads using our platform.",
      "Our program’s students follow up with leads.",
      "A client says, ‘We follow up with leads using your program.’",
    ],
  },
  "quantified result roles": {
    introduces: [
      "Our program increased revenue by 42% and automates follow-up.",
      "Our platform compresses documents by 42%.",
      "Our system calculates a registration fee of $497.",
      "Our system processes a registration fee of $497.",
      "Our platform generates invoices of $497.",
    ],
    mentions: [
      "Our program increased revenue by 42%.",
      "Our platform raised revenue by 20%.",
      "Our program boosted revenue by 30%.",
      "Our system increased profits by 20%.",
      "Our program generated revenue of $24k.",
      "Our program generated profits of $24k.",
      "Our program increased engagement by 42%.",
      "Our program increased productivity by 20%.",
    ],
  },
  "service and financial senses": {
    introduces: [
      "Our program includes technical support for $497.",
      "Our course includes customer support for £497.",
      "Our platform provides technical support for $99 per month.",
      "Our program includes technical support and a $497 fee.",
      "Our program includes a $497 fee and technical support.",
    ],
    mentions: [
      "Our program includes a $497 technical support fee.",
      "Our course includes a mandatory support payment of 497 dollars.",
      "Our program includes financial support of $497.",
    ],
  },
  "passive participant roles": {
    introduces: [
      "Our system is powered by a three-step framework.",
      "Our platform is driven by a practical framework.",
      "Our system is powered by another framework.",
    ],
    mentions: [
      "Our system was replaced by another platform.",
      "Our platform was superseded by a new system.",
      "Our system was displaced by another tool.",
      "Our program was replaced by our platform.",
      "Our platform was replaced with another system.",
      "Our system was superseded with a new platform.",
    ],
  },
  "grounded authors and offers": {
    introduces: [
      'Our founder says, ‘We use a three-step framework.’',
      'Our engineering team explains, "We use a framework."',
      'Our company’s founder says, "We use a framework."',
      'The founder of our company says, "We use a framework."',
      'Our founder explains: "We use a framework."',
      'A client says, "Your system filters messages."',
      'A competitor’s system filters messages. Our platform automates follow-up.',
    ],
    mentions: [
      'A client says, ‘A competitor’s system filters messages.’',
      'A rival’s platform processes orders.',
      'The system of a competitor filters messages.',
      'A client says, "A rival’s platform tracks conversations."',
      'Our customer says, "We use your program."',
      'A founder says, "We use your program."',
      'Our competitor’s founder says, "We use a framework."',
    ],
  },
  "open function semantics": {
    introduces: [
      "Our system filters incoming messages.",
      "Our platform tracks client conversations.",
      "Our system processes orders.",
      "Our system is powered by a three-step framework.",
      "Our platform classifies incoming messages.",
      "Our system summarizes client conversations.",
      "Our tool compresses documents.",
      "Our platform synchronizes calendars.",
      "Our system stores customer records.",
      "Our system with support filters incoming messages.",
      "Our platforms track client conversations.",
      "Our platform is driven by a practical framework.",
      "Our system that clients use filters incoming messages.",
      "Our system processes payments of $497.",
      "Our system calculates a registration fee of $497.",
    ],
    mentions: [
      "A client filters messages using our system.",
      "A customer tracks conversations with our platform.",
      "Our program is praised by founders with platforms.",
      "Our platform is recommended by a founder.",
      "Our system’s users process orders.",
    ],
  },
  "new coordinated clause subjects": {
    introduces: [
      "A client uses our program and our system automates follow-up.",
      "A client uses our program, and our system automates follow-up.",
      "A founder completed our program but our platform filters messages.",
      "A client uses our program, but our system tracks conversations.",
      "We asked a client to use our program and our system filters messages.",
      "We asked a client to use our program, and we use a framework.",
      "A client says a founder uses our program and our system filters messages.",
    ],
    mentions: [
      "A client uses our program and a founder tracks conversations.",
      "A client uses our program, and a customer filters messages.",
      "A client uses our program and works with clients.",
      "A client uses our program, maps workflows and works with clients.",
    ],
  },
  "direct speech controllers": {
    introduces: [
      'A client reports that we use a framework.',
      'We explain, "We use a framework."',
      'We explain: "We use a framework."',
      'A client says, "Your system filters incoming messages."',
      'A client says, "We use your program." Our system filters incoming messages.',
      'A client says, "We use your program," and our system filters messages.',
      "A client says, 'We use programs' and we use a framework.",
      'A client says, ‘We use programs’ and we use a framework.',
    ],
    mentions: [
      'A client says, "We use your program."',
      'A customer reports, "We use your platform."',
      'A founder says, “We use your framework.”',
      "A client says, 'We use your program.'",
      'A customer reports: "We use your platform."',
      'A client says, "We use your program. We use your platform."',
      'A client says, "We use and maintain your framework."',
      'A client says, "We asked a founder to use your program."',
      'A client says, ‘We use our clients’ program.’',
    ],
  },
  "financial nominal content": {
    introduces: [
      "Our program includes a $497 fee and automates follow-up.",
      "Our course includes a registration fee. Our system filters messages.",
      "Price: $497. Our system processes orders.",
      "Our program is a $497 course for qualifying leads.",
    ],
    mentions: [
      "Our program includes a $497 enrollment fee.",
      "Our course includes a mandatory registration fee of 497 dollars.",
      "Our course includes a compulsory tuition payment of £497.",
      "Our program includes a €497 subscription payment.",
      "Our program includes an enrollment fee.",
      "Our course has a $497 registration fee.",
      "Our program offers a $497 rebate.",
      "Our course includes a mandatory registration fee of 497 dollars and three testimonials.",
    ],
  },
  "intransitive predicate scope": {
    introduces: [
      "Our program, whose student uses tools, works independently and maps workflows, includes coaching.",
      "Our platform, whose member uses tools, works smoothly and maps workflows, automates assembly.",
      "Our program, whose student, who uses tools, works independently and maps workflows, includes coaching.",
    ],
    mentions: [
      "Our program, whose student uses tools, works independently and maps workflows, has many alumni.",
      "Our program, whose student uses tools, works smoothly and maps workflows, has many alumni.",
      "Our platform, whose member uses tools, works independently and maps workflows, has many fans.",
      "Our program, whose student uses tools, rests quietly and maps workflows, has many alumni.",
      "Our program, whose student, who uses tools, works independently and maps workflows, has many alumni.",
    ],
  },
  "infinitive control": {
    introduces: [
      "We use a framework to map workflows.",
      "Our system is designed to automate assembly.",
      "Our platform enables teams to automate follow-up.",
      "Our system allows clients to map workflows.",
      "We use and maintain a framework to automate follow-up.",
    ],
    mentions: [
      "We asked a client to use our program.",
      "We encouraged a founder to use our platform.",
      "We invited a customer to use our framework.",
      "We advised a member to use our system.",
      "We asked a client to use and maintain our framework.",
      "We encouraged a founder to consistently use our platform.",
      "We told a client to use our program.",
      "A client was encouraged to use our program.",
      "A founder was invited to use our platform.",
      "We watched a client use our program.",
      "We have encouraged a founder to use our platform.",
      "We can ask a client to use our program.",
      "Our program has encouraged a client to use a framework.",
    ],
  },
  "mechanism and contents roles": {
    introduces: [
      "Our system is built around a three-step framework.",
      "Our platform is designed around a practical process.",
      "Our program is organized around a three-step method.",
      "Our system is composed of three modules.",
      "Our platform is based on a practical framework.",
      "Our system consists of three modules.",
      "Our program consists of guided exercises.",
      "Our platform comprises three modules.",
      "Our system has three modules for qualifying leads.",
      "Our program has guided lessons and exercises.",
      "Our platforms have three modules for qualifying leads.",
      "A client says our system consists of three modules.",
      "A founder reports our platform is built around a practical framework.",
      "Our system that clients use consists of three modules.",
      "Our program which clients use is built around a framework.",
      "Our system organizes workflows.",
      "Our platform routes messages.",
    ],
    mentions: [
      "Our program has many alumni.",
      "Our platform has three awards.",
      "Our program is trusted by founders with systems.",
      "A client uses our system with three modules.",
      "A founder completed our program consisting of three modules.",
      "A client reports our program without expert maps daily and works with 12 clients.",
      "A client says our program without detailed street maps recently and works with 12 clients.",
    ],
  },
  "price proof and mixed evidence roles": {
    introduces: [
      "Our program costs $497 and includes a practical framework.",
      "Our platform won three awards and automates follow-up.",
      "Our system has three awards and maps workflows.",
      "Price: $497. Our system is built around a practical framework.",
      "Founder case study. Our program consists of three modules.",
      "Book a call now. Our system has three modules for qualifying leads.",
    ],
    mentions: [
      "Our program costs $497.",
      "Our platform costs $99 per month.",
      "Our program won three awards.",
      "Our system earned three awards.",
      "Our platform received three awards.",
      "Our course costs 497 dollars.",
      "Our course costs £497.",
      "Our platform costs 99 euros per month.",
      "Our program costs $497 and won three awards.",
      "Our platform has many fans and costs $99.",
    ],
  },
  "clause scope": {
    introduces: [
      "Our program, whose students, who work with 12 clients, use a platform, includes personal coaching.",
      "Our system, whose members, who serve local firms, work independently, automates assembly.",
      "Our program, whose students, as a group, work with clients, includes personal coaching.",
      "A customer confirms that a founder says our platform maps workflows.",
      "Our platform that customers use automates follow-up.",
      "Our system which teams use schedules follow-up.",
      "Our program, whose students say they use a platform, includes coaching.",
      "Our program, whose students, who say they use a platform, work with clients, includes coaching.",
      "Our program, which clients report works with tools, has many alumni.",
      "Our program includes that framework.",
      "Our platform includes those tools.",
      "Our program, whose student uses tools, maps workflows and works with clients, includes coaching.",
      "Our platform, whose members use tools, map workflows, and work with clients, automates assembly.",
      "Our program, whose student, who uses tools, maps workflows and works with clients, includes coaching.",
    ],
    mentions: [
      "Our program, whose students, who work with 12 clients, use a platform, has many alumni.",
      "Our platform, whose customers, who work with agencies, use a system, has many fans.",
      "Our program, whose students work with 12 clients, has many alumni.",
      "Our platform, which customers use each day, has many fans.",
      "A client explains that a founder reports use of our program.",
      "Our program, whose students say they use a platform, has many alumni.",
      "Our program, whose students, who say they use a platform, work with clients, has many alumni.",
      "Our program, whose student uses tools, maps workflows and works with clients, has many alumni.",
      "Our programs, whose students use tools, map workflows and work with clients, have many alumni.",
      "Our platform, whose members use tools, map workflows, and work with clients, has many fans.",
      "Our program, whose student, who uses tools, maps workflows and works with clients, has many alumni.",
      "A client who uses our program, maps workflows and works with clients has many customers.",
      "A client that uses our program, maps workflows and works with clients has many customers.",
    ],
  },
  "subject scope": {
    introduces: [
      "Our practical program works with your existing tools.",
      "We in our professional work use a three-step framework.",
      "We as a team consistently use a three-step framework.",
      "We with our in-house team offer a managed platform.",
      "A customer reports that we as an agency use a framework.",
      "Our system and our platform automate follow-up.",
      "Our system and our platform are managed workflow tools.",
      "Our program and our framework map workflows.",
      "Our company’s system and our agency’s platform automate follow-up.",
      "Our system with guidance and our platform with support automate follow-up.",
      "A client says our system and our platform automate assembly.",
      "Our system, which maps workflows, and our platform automate follow-up.",
      "Our team and our system automate follow-up.",
    ],
    mentions: [
      "We in our professional work report use of our program.",
      "We in our daily work report uses of our systems.",
      "A client from our program works with 12 clients.",
      "A customer within our platform works with 12 clients.",
      "A founder with our framework maps workflows.",
      "A member of our system uses a platform.",
      "Our program’s students and our platform’s users work with clients.",
      "A client and a founder from our program work with clients.",
      "Our team and our program’s students work with clients.",
    ],
  },
  "predicate attachment": {
    introduces: [
      "A client says our program with support maps workflows.",
      "A customer confirms our system under supervision automates assembly.",
      "A founder explains our platform with guidance maps supply.",
      "A client says our program with support automates assembly daily.",
      "Our system automatically schedules follow-up.",
      "Our platform routes messages.",
      "Our program launched last year and works with your existing tools.",
      "Our program runs without expert maps with captions, then works with your existing tools.",
      "Our program with support automates assembly every week.",
      "Our program with support automates daily assembly.",
      "Our program with support maps workflows daily.",
    ],
    mentions: [
      "A client reports our program without detailed street maps daily.",
      "A customer mentions our system without annotated route maps weekly.",
      "A client reports our program without detailed street maps 2 days ago.",
      "A client says our program without expert maps a long time ago.",
      "A client reports our program without detailed street maps every week.",
      "A customer says our system without annotated route maps each month.",
    ],
  },
  "nominal protection": {
    introduces: [
      "We use examples of our framework.",
      "Our program with expert help works with your existing tools.",
      "Our program designed by the professional maps your workflow.",
    ],
    mentions: [
      "Uses and benefits of our program.",
      "Uses for and benefits of our program.",
      "Uses in daily practice and benefits of our platform.",
      "Use cases of our platform.",
      "Use cases for our platform.",
      "Work samples from our program.",
      "Work examples within our system.",
      "Works from our program.",
      "Works by graduates of our program.",
      "Help for graduates of our program.",
      "Help for our program.",
      "Works for users of our platform.",
      "Works by members of our system.",
      "A client reports use of our program.",
      "A customer explains consistent use of our system.",
      "We report use of our program.",
      "We explain the benefits of our platform.",
      "A client completed our program without expert help, then works with 12 clients.",
      "A client completed our program without the professional maps.",
      "A client completed our program without expert maps with captions.",
    ],
  },
  "possessive boundaries": {
    introduces: [
      "Our experienced senior instructors’ program is a six-week course for qualifying leads.",
      "Our small, family-owned company’s program is a six-week course for qualifying leads.",
      "Our program’s framework maps each pain to a repair.",
    ],
    mentions: [
      "Our program’s students work with 12 clients.",
      "Our system’s operators map workflows.",
      "A client completed Acme’s program and works with 12 clients.",
      "A client completed our experienced senior instructors’ program and works with 12 clients.",
      "A member tried the small, employee-owned agency's platform and works with 12 clients.",
    ],
  },
  "copular introductions": {
    introduces: [
      "Our program is a six-week course for qualifying leads.",
      "Our program is a six-week course.",
      "Our system is a guided course.",
      "Our program is a training course.",
      "Our program is a video course.",
      "Our platform is an online course.",
      "Our program is a training course now.",
      "A client says our program is a training course.",
      "Our system is a training course for qualifying leads.",
      "Our platform is a managed workflow system.",
      "Our services are managed follow-up services.",
      "Our modules are self-paced courses for qualifying leads.",
      "A customer confirms our services are integrated workflow tools.",
    ],
    mentions: [
      "Our program is $497.",
      "Our services are popular with platforms.",
      "Our modules are trusted by founders with programs.",
      "A client completed our program and is now a course creator.",
      "Our system is popular with course creators.",
      "Our tool is well-known among service providers.",
    ],
  },
  "plural subjects": {
    introduces: [
      "Our systems are managed follow-up platforms.",
      "Our platforms are integrated workflow systems.",
      "Our programs map workflows.",
      "Our tools automate follow-up.",
      "Our frameworks help teams qualify leads.",
      "A customer says our systems with support map workflows.",
    ],
    mentions: [
      "Our programs’ students work with 12 clients.",
      "Customers from our systems work with 12 clients.",
    ],
  },
  "testimonial/client usage": {
    introduces: [
      "A client tried our program that automates follow-up.",
      "A member joined our system, which maps workflows.",
      "A customer uses our program. Our framework maps each pain to a repair.",
      "A client says our program with a professional works with your existing tools.",
      "A customer reports our program designed by a professional works with your existing tools.",
    ],
    mentions: [
      "A client joined our program and works with 12 clients.",
      "A client completed our program last year and works with 12 clients.",
      "A founder tried our system independently but still works with 12 clients.",
      "One founder uses our program and grew from $0 to $24k in 90 days.",
      "A client who completed our program is a course creator.",
    ],
  },
  "genuine reverse introductions": {
    introduces: [
      "We consistently use a three-step framework.",
      "We carefully map each pain through our framework.",
      "We offer a product for reaching buyers.",
      "Use our framework to qualify leads.",
      "We use and maintain a three-step framework.",
      "A client reports that we in our work use a three-step framework.",
      "We use and maintain a framework.",
    ],
    mentions: [
      "A customer consistently uses our platform.",
      "A client reports uses and benefits of our program.",
      "Works of our program.",
      "Use-case examples for our framework.",
    ],
  },
};

for (const [category, cases] of Object.entries(categories)) {
  for (const [expected, contents] of [[true, cases.introduces], [false, cases.mentions]] as const) {
    for (const content of contents) {
      test(`3A ${category}: ${expected ? "introduction" : "mention"}: ${content}`, () => {
        const result = detect(["You post. Nobody buys.", content]);
        assert.equal(result.breaks.length, expected ? 1 : 0, content);
        if (expected) {
          assert.equal(result.breaks[0].rule_id, "3A");
          assert.equal(result.breaks[0].stage, "Cost");
          assert.equal(result.breaks[0].quote, content);
          assert.match(result.breaks[0].position, /^Section 2 /);
          assert.deepEqual(detect(["You post. Nobody buys.", "Another month costs 12 hours.", content]).breaks, []);
        }
      });
    }
  }
}

test("3A structural evidence is independent of all primary stage tags", () => {
  for (const content of [
    "Our systems are managed follow-up platforms.",
    "A client reports our program without detailed street maps daily.",
  ]) {
    const { page, tagged, breaks } = detect(["You post. Nobody buys.", content]);
    for (const stage of DECISION_SEQUENCE) {
      const retagged = tagged.map((section, index) => index === 1 ? { ...section, stage } : section);
      assert.equal(findDecisionBreakCandidates(page, retagged, ["3A"]).length, breaks.length, `${stage}: ${content}`);
    }
  }
});

test("3A retains hero exclusion and the first genuine solution boundary", () => {
  const description = "Our system maps the workflow.";
  assert.deepEqual(detect([description]).breaks, []);
  const result = detect([
    "You post. Nobody buys.",
    "Our program, whose students, who work with 12 clients, use a platform, has many alumni.",
    description,
    "Another month costs 12 hours.",
  ]);
  assert.equal(result.breaks[0]?.quote, description);
  assert.match(result.breaks[0]?.position ?? "", /^Section 3 /);
});
