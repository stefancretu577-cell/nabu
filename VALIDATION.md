# Validation plan

Nabu is a prototype, and none of its measures is validated yet. This plan sets out how each one would be checked, first against the NASA Cognition battery and then in a pilot.

## 1. Task-by-task comparison with the NASA Cognition battery

Cognition (Basner et al., *Aerosp Med Hum Perform* 2015) has 10 tests that astronauts self-administer in about 16 minutes. It is part of NASA's Behavioral Health and Performance Standard Measures. Each Nabu task is a short, game-like version of one domain.

| Nabu task | Domain | Cognition test it is compared with | Nabu outcome | Cognition outcome | Expected relation |
|---|---|---|---|---|---|
| Catch the meteor | Vigilant attention | Psychomotor Vigilance Test (PVT-B) | Median RT, lapses > 500 ms | Mean 1/RT, lapses | r ≥ .6 (same paradigm, fewer trials) |
| Fix the panel | Visual working memory | Visual Object Learning Test (VOLT) | Span | Accuracy | r ≥ .4 |
| Signal echo | Working memory | Fractal 2-Back (F2B) | Accuracy % | Accuracy, d′ | r ≥ .5 |
| Docking arrows | Attention / interference | Digit Symbol Substitution (DSST) and Abstract Matching (AM) speed | Inverse efficiency (ms), interference | Correct per minute | r ≥ .4 (different paradigm) |
| Ship or mirror | Spatial orientation | Line Orientation Test (LOT) | Correct per minute | Accuracy, speed | r ≥ .4 |
| Oxygen tanks | Risk decision-making | Balloon Analog Risk Test (BART) | Adjusted pumps | Adjusted pumps | r ≥ .6 (same paradigm) |
| Crew faces | Emotion recognition | Emotion Recognition Test (ERT) | Correct per minute | Accuracy, bias | r ≥ .3 (drawn faces, not photographs) |
| Pattern lock | Abstract reasoning | Matrix Reasoning Test (MRT) | Correct per minute | Accuracy | r ≥ .4 |
| Target taps | Sensorimotor speed | Motor Praxis (MP) | ms per hit, misses | Speed | r ≥ .5 |
| Steady hand | Continuous fine motor | (no Cognition test; compared with a manual tracking task) | Mean distance | – | Exploratory |

### Analyses
- **Concurrent validity:** Pearson or Spearman correlation per pair, with 95% CI, from a counterbalanced session in which each participant does both batteries.
- **Test-retest reliability:** ICC(2,1) over 3 sessions one week apart. Target ≥ .7 for the tasks used for drift.
- **Practice effects:** the slope over the first 10 sessions. This decides how many sessions the baseline needs (the prototype uses 3, or pre-flight sessions).
- **Sensitivity to fatigue:** each task under rested conditions and after 24 h of sleep deprivation or a night shift. The effect size is compared with Cognition's published effects.
- **Drift rule:** false-alarm rate of the EWMA rule (λ = .35, watch at z ≥ 1.5, act at z ≥ 2.5 or 3 sessions at ≥ 1.5) on rested repeated sessions. Target is fewer than 1 "act" flag per person per month. The thresholds are tuned on this data.
- **Equivalence:** the order (Nabu first or Cognition first) is counterbalanced, and order effects are reported.

### Other measures
| Measure | Reference standard |
|---|---|
| Sleep log | Actigraphy (wrist) and the Consensus Sleep Diary |
| Workload | Full NASA-TLX with pairwise weights |
| Crew cohesion | Group Environment Questionnaire, and observer ratings in the analog |
| Guardian | Expert-labelled analog journal sentences (consented, de-identified): precision and recall for level ≥ 2, error analysis |
| Body twin | Wearable values against the reference device. Scans against DXA (body composition) |

## 2. Pilot A: university study (about 8 weeks)

- **Participants:** 40 healthy adults (students and staff), 18–45, with no neurological or psychiatric diagnosis.
- **Design:** within-subject.
  - Week 1: training and baseline (5 Nabu sessions, 2 Cognition sessions).
  - Weeks 2–7: Nabu daily on their own phones. Cognition once a week in the lab.
  - Week 8: a sleep-restriction challenge (5 h for 2 nights) for the volunteers who consent to it.
- **Primary outcomes:** concurrent validity (section 1) and test-retest ICC.
- **Secondary outcomes:**
  - Adherence: % of days done, and whether coins for taking part (rather than score) keep adherence up.
  - Whether drift flags appear during sleep restriction but not before it.
  - Usability: SUS, and short interviews.
- **Ethics:** university ethics board approval and informed consent. Data stays on the participants' devices except numbers (as in [PRIVACY.md](PRIVACY.md)). No journal text is collected.
- **Sample size:** 40 participants gives about 80% power to detect r = .43 at α = .05 (two-sided). Dropout of 15% is expected.

## 3. Pilot B: analog habitat mission (2–8 weeks)

- **Setting:** an analog habitat (for example HERA, HI-SEAS, MDRS or LunAres), a crew of 4–6, with a communication delay of 5–20 min. This matches the delay setting already in Nabu.
- **Protocol:**
  1. Pre-mission baseline: 5 sessions for each task, and a 3D scan.
  2. In mission: daily tasks (3 per day, rotating), sleep log and workload, crew check-in, and the wearable if one is available.
  3. A Cognition session every 2 weeks.
  4. A psychologist uses the console with the delay switched on.
- **Outcomes:**
  - Whether the drift and crew warnings come before events noted by mission support or observers (lead time, sensitivity, false alarms).
  - How the crew uses the self-care options, and whether ratings improve afterwards.
  - Whether the psychologist finds the console actionable (interviews).
  - Whether the crew finds the privacy model acceptable (questionnaire).
- **Safety:** Guardian level 3 and medical flags go to the analog's mission support under its usual protocol. Nabu does not replace it.

## 4. What must be true before any operational use

1. Reliability and validity meet the targets above, or the task is dropped or redesigned.
2. The drift thresholds have been tuned on real repeated-measures data.
3. Guardian has been evaluated on real text by clinicians, with a clear escalation path.
4. Security has been reviewed independently, and accounts and roles replace the share link.
5. Regulatory status is assessed: as long as Nabu stays "trend and flag, not diagnosis", it is a wellness tool. Anything diagnostic would make it a medical device.
