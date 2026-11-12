# DIAG architecture

## Design goals

1. Preserve the exact decision sequence: Recognition → Pain → Cost → Consequence → Mechanism → Proof → Result and price → Ask.
2. Treat the earliest failed stage as the root break.
3. Maintain strict evidence-based output requirements.
4. Separate domain rules from orchestration and execution.
5. Keep all assumptions and weights in config files, not in code.
6. Enforce the calibration-first build order before any screen work begins.

## Contract constraints

This repository preserves the earlier diagnostic pipeline while defining a separate contract boundary for the finalized Recommended Sequence Engine v1:

- Phase 1–5 records remain in their existing contracts; the engine-facing `CandidateBreak` is a validated adapter with mandatory priority and status.
- Section Intelligence supplies every required Part 1 section field, material line, and page fact. Each section has one primary `element_type`, selected in the locked order `hero`, `outcome`, `product`, `authority`, `positioning`, `mechanism`, `proof`, `price`, `commit_button`, `form`, `faq`, `nav`, `footer`; no detections fall back to `outcome`. `mixed` and `elements_inside` preserve multiple detected element types and contained controls. The engine boundary does not infer missing data.
- The canonical rule registry is the single source for rule names, class, active state, J state, and verification state.
- The finalized v1 settings are isolated in versioned config, including the C ask gate, J defaults, disabled 5C, cost selector, and stage phrases.
- The Part 8 paid output is a separate type. The earlier free/paid diagnostic output contract is unchanged.
- Recommended Sequence Engine transformations, verification, UI, API, and Stripe behavior are not implemented in this contract-reconciliation step.

## Module map

### Application layer

- `src/app/bootstrap.ts`
  - Creates engine configuration and registry metadata without triggering the reasoning engine.
- `src/index.ts`
  - Entry point for the architecture boundary and future CLI/API wiring.

### Config layer

- `src/config/rule-list.ts`
  - Canonical v1 rule registry; compatibility ID/name views are derived from it.
- `src/config/recommended-sequence.ts`
  - Locked Recommended Sequence Engine v1 settings and stage phrases.
- `src/config/impact-assumptions.ts`
  - Assumption table for revenue-at-risk ranges by priority level.
- `src/config/priority-weights.ts`
  - Priority score formula and rule weights.
- `src/config/dependency-table.ts`
  - Root-cause dependency rules, including caused-by and separate-break handling.
- `src/config/confidence-cutoffs.ts`
  - Confidence thresholds and validation cut-offs.
- `src/config/user-data-policy.ts`
  - Session-only data handling default for visitor, customer, and revenue inputs.

### Domain layer

- `src/domain/diagnosis/DecisionBreak.ts`
  - Existing Phase 1–6 decision-break record; retained for backward compatibility.
- `src/domain/diagnosis/CandidateBreak.ts`
  - Strict engine-facing break contract and adapter, including mandatory status.
- `src/domain/diagnosis/DecisionSequence.ts`
  - Canonical stage order: Recognition, Pain, Cost, Consequence, Mechanism, Proof, Result and price, Ask.

### Rules layer

- `src/rules/RuleRegistry.ts`
  - Public export of the canonical v1 registry.
- `src/rules/DecisionBreakRules.ts`
  - Static rule registry for the DIAG rule IDs, including the required additions for story/positioning-before-need, feature-stack dilution, and commitment-before-value.

### Services layer

- `src/services/PageScanner.ts`
  - Page reader boundary for URL-to-text coverage and reading-order handling.
- `src/services/SectionIntelligence.ts`
  - Converts existing PageDocument and tagged sections to the validated Part 1 contract.
- `src/services/DiagnosticPipeline.ts`
  - Pipeline orchestration boundary only. No diagnosis logic is implemented here.
- `src/services/PriorityScorer.ts`
  - Existing Phase 5 priority scoring.
- `src/services/DiagnosticOutputBuilder.ts`
  - Existing Phase 6 free/paid candidate output builder.
- `src/services/RootCauseResolver.ts`
  - Existing Phase 4 configured root/dependency resolution.

### Contracts layer

- `src/contracts/DiagnosticOutput.ts`
  - Exact free and paid output schema, including the required 11 fields and the display split.
- `src/contracts/RecommendedSequenceOutput.ts`
  - Typed Part 8 paid output shape; no sequence transformations are implemented here.
- `src/contracts/EngineInput.ts`
  - Input schema for page source, visitor numbers, customer counts, revenue, and currency.

## Required output schema

The engine must produce a normalized break object with the following fields:

1. `rule_id`
2. `stage`
3. `break_name`
4. `quote`
5. `position`
6. `they_think_now`
7. `they_need_to_think`
8. `missing`
9. `root_or_caused_by`
10. `priority_score`
11. `fix_in_sequence`

Free output shows only the fields required by the UI. Paid output includes the remaining data, including the fix in sequence and modeled estimate details.

## Pipeline boundary

PageReader → SectionTagger → SectionIntelligence → BreakFinder → RootCauseResolver → PriorityScorer → RecommendedSequenceEngine

The first six stages exist. The final engine is a contract boundary only; its state machine, operation table, conflict resolver, verification pass, and output builder remain future work.

## Recommended Sequence Engine build order

When engine implementation is authorized, preserve the finalized spec’s order:

1. State machine and T1/T10/T11/T16.
2. Operation table and T2–T8/T14.
3. Conflict resolution, ask gate, T6/T7/T13.
4. Verification pass.
5. Output builder and deterministic reason templates.
6. Edge cases and T9/T12/T15.
7. Brief-only rules and single-rule seeds.
8. Paid output structure.

## Architectural rule

Section Intelligence is the producer of Part 1. The future engine must validate and consume that data as-is; it must not infer missing contract fields. Contract reconciliation does not authorize implementation of sequence operations or new diagnostic reasoning.
