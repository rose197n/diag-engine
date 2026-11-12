# DIAG diagnosis engine

This repository is intentionally structured as an architecture-first implementation for the DIAG diagnosis engine described in the framework contract in [docs/diag-framework.md](docs/diag-framework.md).

## Current status

- Framework capture: complete and preserved exactly
- Architecture: updated to match the implementation specification
- AI diagnosis logic: intentionally deferred until the engine contracts, config tables, and validation flow are complete

## Architecture intent

The engine is organized around a strict decision sequence, fixed config tables, and a calibration-first build order. The production logic is not implemented here; the repository only defines the required boundaries and contracts.

### Core folders

- `src/app/` – bootstrap and future execution entrypoints
- `src/config/` – versioned rule tables, score weights, dependency table, confidence cut-offs, and assumption tables
- `src/contracts/` – strict payload schemas for engine inputs, break output, and the free/paid surfaces
- `src/domain/diagnosis/` – domain models and stage metadata
- `src/rules/` – rule registry and rule IDs without logic execution yet
- `src/services/` – page reader, pipeline orchestration, and scoring services as placeholders
- `docs/` – framework source, architecture spec, and build-order notes

## Required specification alignment

This repository now reflects the implementation spec updates:

- Free diagnosis and paid estimate flow
- Exact output schema with 11 fields
- root/cause dependency model
- versioned config separation from code
- calibration-first build order
- no screen implementation before the engine passes validation

## Important boundary

No reasoning engine, scoring algorithm, or page-analysis behavior is implemented in this architecture pass. This repository intentionally stops at the contract and configuration layer so the actual diagnosis engine can be added only after the rules, dependency logic, and calibration targets are finalized.

## Build order to follow next

1. Freeze benchmark set and rewrite gold diagnoses
2. Page reader: URL to text in reading order, coverage check
3. Section tagger
4. Break finder
5. Root, dependency and priority layer
6. Benchmark pass and rule tuning
7. Free diagnosis screen
8. Inputs, baseline and modeled estimate
9. Paid bridge and offer
