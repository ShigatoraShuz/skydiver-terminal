# AEROVELL Final Update Report

Lloyd, we updated the **Measured jumps** interface and added **canopy inflation duration** as a new simulation variable. The original instant-opening model remains available as the baseline, and the Experiment Lab now shows what changes when the canopy takes time to open.

## Measured jumps UI

- CSV import and demo recordings now have separate panels, with a clear message when no demos are installed.
- The layout adapts to desktop and mobile. Once a recording loads, the tab shows its status, descent settings, measurement selection, and simulation actions.
- Results highlight altitude RMSE, downward velocity RMSE, and the number of overlapping samples. CSV import, comparison, and export were verified at desktop and mobile widths.

## Canopy inflation experiment

**Setup > Advanced settings** now includes **Canopy inflation duration (s)**. The default of **0 s** preserves the original instant-opening behavior. A positive duration increases the effective drag area linearly from its freefall value to its fully open canopy value.

In **Experiment Lab**, choose **Canopy inflation duration** as the input to vary. The default trials run at **0, 1, and 3 seconds**. The results table and CSV include peak modeled vertical deceleration and altitude lost between deployment and full inflation. If ground contact occurs first, the table marks inflation as incomplete.

### Results using the Classroom reference scenario

All three runs used the same mass, deployment altitude, final canopy drag area, and time step. Inflation duration was the only input varied.

| Inflation duration | Peak modeled vertical deceleration | Altitude lost before full inflation |
| --- | ---: | ---: |
| 0 s (instant) | 39.24 m/s² | 0.00 m |
| 1 s (gradual) | 17.86 m/s² | 44.65 m |
| 3 s (gradual) | 9.31 m/s² | 118.42 m |

In this scenario, a longer opening reduced the peak modeled deceleration and increased the altitude used before the canopy reached its fully open drag area. These are simulation results for the specified inputs. The experiment did not measure actual opening shock.

## Alignment with the paper and related work

Section 3.3 of our paper changes effective drag area instantly at deployment and identifies interpolation over an opening interval as a future extension. We implemented that extension while retaining Newton's second law, quadratic drag, and Forward Euler integration. At 0 seconds, the new model reduces to the paper's original deployment rule. The new parameter changes how drag develops during opening while using the same governing equations.

The [Gordon & Guilfoos Skydiver Project](https://www.intromodeling.com/wp-content/uploads/2021/11/Skydiver-Project.pdf) provides the classroom baseline for freefall, open-canopy descent, and sensitivity tests. [Published parachute-payload research](https://onlinelibrary.wiley.com/doi/10.1155/2012/182907) already uses a gradual increase in drag area during inflation. **AEROVELL's contribution is a controlled, reproducible classroom experiment that extends the cited baseline and quantifies the trade-off between peak deceleration and altitude lost during opening.**

## Verification

- All **22 backend tests** passed, including instant-opening compatibility, gradual opening metrics, and ground contact before full inflation.
- TypeScript and the production build passed.
- Desktop (1280 px) and mobile (390 px) browser checks passed for the new Setup input, Experiment Lab comparison, and CSV export.
