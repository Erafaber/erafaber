export const meta = {
  name: 'delivery',
  description: 'One delivery of the current stage: build, then cover, play and review it in parallel, fix serious problems once, re-check',
  whenToUse: 'To build (or finish) one feature of docs/plan/features.json. Rules and an example: .claude/rules/orchestration.md',
  phases: [
    { title: 'Build', detail: 'one builder inside the files it owns' },
    { title: 'Verify', detail: 'scenario writer, play-tester and code reviewer in parallel' },
    { title: 'Fix', detail: 'one fixer and one re-check, only for serious problems' },
    { title: 'Timing', detail: 'a timekeeper measures where the time went and removes waste' },
  ],
}
// args (an object; example in .claude/rules/orchestration.md, "Running a delivery"):
//   feature      id(s) in docs/plan/features.json, e.g. "peer-play"                      (required)
//   brief        what the builder must deliver: numbered, concrete, testable            (required unless skipBuild)
//   owns         the files the builder may edit, e.g. "client/*, scripts/build-site.mjs" (required unless skipBuild)
//   scenario     what the suite must check (optional: the scenario writer derives it from the brief)
//   review       extra things the code reviewer must look for (optional)
//   play         extra things the play-tester must do (optional)
//   reviewModel  'opus' to review on Opus instead of Fable: low-risk deliveries or no Fable access (optional)
//   skipBuild    true when the code is already in the working tree and only needs covering and verifying
//   state        one paragraph on where the project stands, if the docs do not say it yet (optional)
// Returns { feature, stopped?, unverified, passes, serious, stillOpen, minor, minorFiled, summaries, notChecked, fixReport, timing }.
// timing: the timekeeper's reports (after the build, at the end); its edits are uncommitted like everything else.
// Not accepted when: stopped is set, unverified or stillOpen is not empty, or passes is not true.
// minorFiled false: the session that launched the run appends `minor` to BACKLOG.md.
// Roles (model, effort, standing instructions): .claude/agents/*.md
const a = args && typeof args === 'object' ? args : {}
if (!a.feature) throw new Error('delivery: args.feature is required (an id in docs/plan/features.json)')
if (!a.skipBuild && (!a.brief || !a.owns)) throw new Error('delivery: args.brief and args.owns are required (or skipBuild: true)')

const STATE = `Delivery: "${a.feature}" of docs/plan/features.json. Read the delivery's contract (docs/plan/stageN.md, or blockchain/CONTRACT.md for a chain- delivery) and the matching sections of NOTES.md.${a.state ? `\nState: ${a.state}` : ''}`
const TASK = `${a.brief ? `\n\nWhat was to be delivered:\n${a.brief}` : ''}${a.owns ? `\nFiles the builder owned: ${a.owns}` : ''}`
const TREE = '\nThe delivery is uncommitted in the working tree: see `git status --porcelain`, `git diff HEAD`, and read in full every untracked file git status lists (git diff does not show them).'
const PROBLEM = { type: 'object', required: ['file', 'severity', 'description', 'evidence', 'fix'], properties: {
  file: { type: 'string' }, line: { type: 'integer' },
  severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
  description: { type: 'string' },
  evidence: { type: 'string', description: 'How it was found and how to see it again: the command and its output, the browser steps and screenshot path, or the code path' },
  fix: { type: 'string' } } }
const VERDICT = { type: 'object', required: ['summary', 'notChecked', 'problems'], properties: {
  summary: { type: 'string' }, notChecked: { type: 'string' }, problems: { type: 'array', items: PROBLEM } } }
const COVERAGE = { type: 'object', required: ['summary', 'passes', 'problems'], properties: {
  summary: { type: 'string', description: 'What the scenario checks and the result table of the scenarios run' },
  passes: { type: 'boolean', description: 'The value you left in docs/plan/features.json' },
  problems: { type: 'array', items: PROBLEM } } }

phase('Build')
const build = a.skipBuild
  ? 'There is no builder report: the code is already in the working tree, uncommitted. Nothing in it has been verified; treat what NOTES.md says about it as claims.'
  : await agent(`${STATE}\n\nYOU OWN: ${a.owns}\n\nDeliver:\n${a.brief}`, { label: `build: ${a.feature}`, phase: 'Build', agentType: 'builder' })
if (build == null) return { feature: a.feature, stopped: 'The builder did not report; nothing was verified.' }

// the only barrier is before the fixer, which needs every finding at once
phase('Verify')
const ctx = `${STATE}${TASK}${TREE}\n\nBuilder report:\n${build}`
const TIME = 'You are a checkpoint of the delivery workflow "' + a.feature + '". Measure this run with `node scripts/agent-times.mjs`.'
const [cover, play, review, timeBuild] = await parallel([
  () => agent(`${ctx}\n\nCover this delivery in the verification suite.${a.scenario ? `\nIt must check:\n${a.scenario}` : ''}`,
    { label: `scenario: ${a.feature}`, phase: 'Verify', agentType: 'scenario-writer', schema: COVERAGE }),
  () => agent(`${ctx}\n\nA scenario writer and a code reviewer work at the same time; their servers and browsers share this machine.${a.play ? `\n\nAlso:\n${a.play}` : ''}`,
    { label: 'verify: play', phase: 'Verify', agentType: 'play-tester', schema: VERDICT }),
  () => agent(`${ctx}\nscripts/verify/ is being written by the scenario writer while you work: skip it.${a.review ? `\n\nAlso look for:\n${a.review}` : ''}`,
    { label: 'verify: code review', phase: 'Verify', agentType: 'code-reviewer', schema: VERDICT, ...(a.reviewModel ? { model: a.reviewModel } : {}) }),
  // the timekeeper watches while the others work: here it may change only the roles' instructions (the fixer and
  // the re-checker start after it and read them), since the verifiers are using the test tooling
  () => a.skipBuild ? null : agent(`${TIME}\nCheckpoint 1: the builder has finished; a scenario writer, a play-tester and a code reviewer are working now. Other agents of the run have NOT finished: change only the roles' instructions and rule 14 of .claude/rules/orchestration.md, and report. Do not run the suites yourself.`,
    { label: 'timing: build', phase: 'Timing', agentType: 'timekeeper' }),
])
const unverified = [!cover && 'suite coverage and passes', !play && 'play', !review && 'code review'].filter(Boolean)
if (unverified.length) log(`Did not report: ${unverified.join(', ')}. Those areas are UNVERIFIED.`)
const problems = [cover, play, review].filter(Boolean).flatMap((v) => v.problems)
const serious = problems.filter((p) => p.severity !== 'minor')
const minor = problems.filter((p) => p.severity === 'minor')
log(`Verification: ${serious.length} serious, ${minor.length} minor.`)

// one fix round and one re-check, only for serious problems; what survives goes back to the maintainer
let fixReport = null, recheck = null
if (serious.length) {
  phase('Fix')
  fixReport = await agent(`${STATE}${TASK}${TREE}\n\nBuilder report:\n${build}\n\nSERIOUS:\n${JSON.stringify(serious, null, 1)}\n\nMINOR:\n${JSON.stringify(minor, null, 1)}`,
    { label: 'fix', phase: 'Fix', agentType: 'fixer' })
  if (fixReport == null) log('The fixer did not report: the serious problems are still open.')
  else {
    recheck = await agent(`${STATE}\n\nA fixer worked on these serious problems:\n${JSON.stringify(serious, null, 1)}\n\nFixer report:\n${fixReport}`,
      { label: 're-check', phase: 'Fix', agentType: 're-checker', schema: VERDICT })
    if (recheck == null) log('The re-check did not report: the fixes are UNVERIFIED.')
  }
}
const stillOpen = !serious.length ? [] : recheck ? recheck.problems.filter((p) => p.severity !== 'minor') : serious
phase('Timing')
const timeEnd = await agent(`${TIME}\nCheckpoint 2, the last step: every other agent of the run has finished, so you may also change the test tooling. Keep your own runs short: measure single commands, never the full suites (the launching session runs them next).${timeBuild ? `\n\nYour checkpoint 1 report:\n${timeBuild}` : ''}`,
  { label: 'timing: end', phase: 'Timing', agentType: 'timekeeper' })
return { feature: a.feature, unverified, passes: cover ? cover.passes : null, serious, stillOpen, minor, minorFiled: fixReport != null,
  summaries: { scenario: cover && cover.summary, play: play && play.summary, review: review && review.summary, recheck: recheck && recheck.summary },
  notChecked: [play && play.notChecked, review && review.notChecked, recheck && recheck.notChecked].filter(Boolean), fixReport,
  timing: [timeBuild, timeEnd].filter(Boolean) }
