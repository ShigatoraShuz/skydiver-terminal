# Paper and implementation alignment audit

Audited locally on December 2, 2026. Baseline: commit `8865661` on
`aerovell/canopy-inflation-measured-jumps`. Enhancements are uncommitted local
changes on `aerovell/verification-validation-enhancement`. Nothing was pushed.

## Background inspected

- Chat: **Skydiver Project Validation Review**, including the supplied complete
  **AEROVELL — Complete Computational Science Project Enhancement** prompt.
- Local `CS-SKYDIVER (1).pdf`: updated paper with canopy inflation, Sections
  5.2 and 6.4, baseline commit 8865661 and original GNSS comparison.
- Local `AEROVELL-SKYDIVER-SIMULATION.pdf`: presentation with the same reference
  inputs, three inflation trials, numerical verification and GNSS comparison.
- `Chapter_6_-_Verification_Validation_and_Errors.pdf`: distinguishes checking
  implementation from comparison with reality; acceptable errors depend on
  intended purpose and risks. The new interfaces preserve that distinction.
- Existing solver, model/API schemas, atmosphere, GNSS parser, experiment and
  measurement workflows, automated tests and project handover.

The supplied PDFs were read without overwriting them. Word text conversion can
lose equation glyphs, so formula checks use the original solver and the explicit
equations in the review prompt rather than corrupted extracted symbols.

## Original results reproduced

Run `.venv\Scripts\python.exe scripts\reproduce_paper.py` from the repository.
Full precision JSON and CSV are written to gitignored `local-data/experiments/`.
Provider CSVs are already installed locally; no new raw data was downloaded.

| Paper quantity | Original reported value | Reproduced value |
| --- | ---: | ---: |
| 0 s inflation, peak deceleration | 39.24 m/s² | 39.24 m/s² |
| 0 s inflation, altitude loss | 0.00 m | 0.00 m |
| 1 s inflation, peak deceleration | 17.86 m/s² | 17.86 m/s² |
| 1 s inflation, altitude loss | 44.65 m | 44.65 m |
| 3 s inflation, peak deceleration | 9.31 m/s² | 9.31 m/s² |
| 3 s inflation, altitude loss | 118.42 m | 118.42 m |
| Constant-density GNSS altitude RMSE | 928.93 m | 928.93 m |
| Constant-density GNSS velocity RMSE | 28.89 m/s | 28.89 m/s |
| Standard-atmosphere GNSS altitude RMSE | 1140.22 m | 1140.22 m |
| Standard-atmosphere GNSS velocity RMSE | 34.51 m/s | 34.51 m/s |

GNSS window remains elapsed 1080.6–1140.6 s, 301 overlapping observations,
ground MSL 0 m, mass 75 kg, body effective area 0.5 m², Δt=0.05 s, no canopy.
The original raw-file fingerprint is preserved in the exported report.
The extra error metrics do not change that initialization or overlap policy.

## Supplementary features and paper sections

| Enhancement | Relation to paper | How to describe it |
| --- | --- | --- |
| Gravity-only mode, null terminal velocity | Supplements Sections 3 and 6.1 | Independent theoretical benchmark, added after the reported study |
| Chapter 14 SI preset | Supplements classroom context | 1219.2 m release / 609.6 m deployment; equipment and mass remain illustrative |
| Verification page and analytical API | Exposes Sections 3.1 and 6.1 | Same solver, dynamic absolute/relative error and convergence calculations |
| Inflation refinement and exports | Reproduces Sections 5.2 and 6.4 | Same ramp, events and inputs; no new physical opening-load model |
| Validation entry and Python alignment | Extends Sections 4.3 and 6.3 | RMSE preserved; MAE, bias, residuals, relative errors and criteria are new |
| Optional inflation in GNSS comparisons | Extends Section 6.4 interface limitation | Uses the existing prescribed ramp; needs suitable deployment observations |
| Learn formula library and worked example | Explains Sections 2–4 | Educational explanations, not additional empirical findings |
| Test-report viewer | Extends verification evidence | Point-in-time generated tests; never executes shell commands through the API |

## Two paper details needing an explicit revision if updating the manuscript

1. Section 6.4 currently says the Measured Jumps interface supports only
   instantaneous opening. The enhanced local interface also accepts a user-defined
   inflation duration. Label this as a later software enhancement. Do not rewrite
   the original GNSS experiment as if it included canopy inflation.
2. At Δt=0.0125 s and 3 s inflation, the current and original solver produce
   altitude loss **117.86499451730015 m**, rounding to **117.86 m**. The paper says
   **117.87 m**. The review chat also identified the 0.01 m difference. The solver
   and expected results were not adjusted to conceal it. The main 0.05 s research
   table and its trend remain unchanged.

The paper's 22-test count belongs to its historical baseline. The enhancement
currently has 31 passing backend cases; the dynamic generated report is the
authority for current counts and source fingerprints. Do not retroactively call
these new tests part of the original paper.

## Claim boundaries

No calibration or machine learning was added. There are no suitable documented
calibration/independent-validation jumps in the supplied demos. Random row
selection is not a population risk model. Synthetic browser fixtures test UI and
alignment only; they are never presented as measured scientific evidence.
User criteria have no supplied pass defaults and must specify an educational
purpose and justification. Meeting those criteria is not operational safety
certification, and an unmatched weather/jump combination remains a sensitivity
experiment. No new finding of successful empirical validation is claimed.

## Verification performed

- Original 22 backend tests preserved; expanded suite: 31 passed.
- Original inflation and both GNSS RMSE results reproduced using the existing
  local provider log and production solver.
- TypeScript and production build checked.
- Desktop/mobile scientific, weather, dataset-option and measurement-selection
  workflows checked with a real local API, including exports and Simulate handoff.
- The historical `tests/browser_flow.py` remains incompatible with the redesign
  (intro canvas / removed Play preview controls). A diagnostic run stopped at the
  removed Play preview control. It is not claimed to pass. New targeted suites
  cover the enhanced workflows; the old suite is preserved unchanged.
