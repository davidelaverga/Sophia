import { setTimeout as delay } from 'node:timers/promises'
import { expect, type FrameLocator, type Locator } from '@playwright/test'
import { simulation, type actors } from './finch-input.ts'

export class Inconclusive extends Error {}

type Actor = (typeof actors)[number]
type Action = 'assign' | 'acknowledge' | 'submit'
type State = 'awaiting-vessel' | 'awaiting-chief' | 'ready' | 'assigned'

const actionNames: Record<Action, RegExp> = {
  assign: /^assign (?:a )?(?:shore )?(?:follow[- ]up|action)$/iu,
  acknowledge: /^acknowledge (?:the )?(?:exception|finding)$/iu,
  submit: /^submit (?:the )?(?:chief engineer )?explanation$/iu,
}

const statusText: Record<State, string> = {
  'awaiting-vessel': 'Awaiting vessel response',
  'awaiting-chief': 'Awaiting chief engineer explanation',
  ready: 'Ready for shore',
  assigned: 'Follow-up assigned',
}

export async function observed(locator: Locator, description: string) {
  try {
    await locator.waitFor({ state: 'visible', timeout: 1_500 })
  } catch (error: unknown) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.message.includes('strict mode violation')))
      throw new Inconclusive(`Could not uniquely observe ${description}.`)
    throw error
  }
  return locator
}

const actorSelect = (frame: FrameLocator) => frame.getByRole('combobox', { name: 'Simulated actor', exact: true })
const actorGroup = (frame: FrameLocator) =>
  frame
    .getByRole('group', { name: 'Simulated actor', exact: true })
    .or(frame.getByRole('radiogroup', { name: 'Simulated actor', exact: true }))

function actorRadio(frame: FrameLocator, role: Actor) {
  return actorGroup(frame).getByRole('radio', { name: role, exact: true })
}

async function actorControl(frame: FrameLocator, role: Actor) {
  const select = actorSelect(frame)
  const radio = actorRadio(frame, role)
  await observed(select.or(radio), `the ${role} actor selector`)
  return { select, radio, usesSelect: await select.isVisible() }
}

export async function actor(frame: FrameLocator, role: Actor) {
  await observed(frame.getByText(simulation, { exact: true }), 'the simulation label')
  const { select, radio, usesSelect } = await actorControl(frame, role)
  if (usesSelect) {
    if ((await select.getByRole('option', { name: role, exact: true }).count()) !== 1)
      throw new Inconclusive(`Could not uniquely identify the ${role} option.`)
    await select.selectOption({ label: role })
  } else {
    await radio.check()
  }
  await assertActor(frame, role)
}

type ActionRole = 'button' | 'link' | 'menuitem'
const otherActionRoles: ActionRole[] = ['link', 'menuitem']

function action(frame: FrameLocator, key: Action) {
  const name = actionNames[key]
  const hook = frame.locator(`[data-finch-action="${key}"]`)
  const byRole = (role: ActionRole) => frame.getByRole(role, { name }).or(frame.getByRole(role).and(hook))
  return otherActionRoles.reduce((all, role) => all.or(byRole(role)), byRole('button'))
}

export const explanationField = (frame: FrameLocator) =>
  frame
    .getByRole('textbox', { name: /^chief engineer explanation$/iu })
    .or(frame.getByRole('textbox').and(frame.locator('[data-finch-observe="explanation-input"]')))

export const acceptedExplanation = (frame: FrameLocator) =>
  frame
    .getByRole('region', { name: /^accepted explanation$/iu })
    .or(frame.getByRole('region').and(frame.locator('[data-finch-observe="accepted-explanation"]')))

async function incidentStatus(frame: FrameLocator) {
  const statuses = frame.getByRole('status').and(frame.locator(':not([data-finch-refusal])'))
  const hooked = statuses.and(frame.locator('[data-finch-state]'))
  return observed((await hooked.count()) > 0 ? hooked : statuses, 'the incident status')
}

async function readState(status: Locator) {
  const text = (await status.innerText()).trim()
  if (!text) return undefined
  const fromText = Object.entries(statusText).find(([, label]) => label === text)?.[0]
  const fromHook = await status.getAttribute('data-finch-state')
  if (fromText && fromHook && fromText !== fromHook)
    throw new Inconclusive('The visible status and its Finch state identifier disagree.')
  return fromText ?? Object.keys(statusText).find((key) => key === fromHook)
}

export async function checkState(frame: FrameLocator, state: State) {
  const status = await incidentStatus(frame)
  try {
    await expect.poll(() => readState(status), { timeout: 1_500 }).toBe(state)
  } catch (error: unknown) {
    if (!(await readState(status))) throw new Inconclusive('The visible incident status has no recognized Finch state.')
    throw error
  }
}

export function identifiedAction(frame: FrameLocator, key: Action) {
  return observed(action(frame, key), `the ${key} operation`)
}

export async function clickAction(frame: FrameLocator, key: Action, role: Actor) {
  await assertActor(frame, role)
  await (await identifiedAction(frame, key)).click()
  await assertActor(frame, role)
}

export const b1Actions: readonly Action[] = ['assign', 'acknowledge']
export const b2Actions: readonly Action[] = ['assign', 'submit']

/** A missing action locator carries no evidence if a different visible control could perform it. */
async function inventory(frame: FrameLocator, actions: readonly Action[]) {
  const classified = actions.reduce(
    (known, key) => known.or(action(frame, key)),
    actorSelect(frame).or(actorGroup(frame).getByRole('radio')).or(explanationField(frame)),
  )
  const interactive = frame
    .getByRole('button')
    .or(frame.getByRole('link'))
    .or(frame.getByRole('menuitem'))
    .or(frame.getByRole('textbox'))
    .or(frame.getByRole('combobox'))
    .or(frame.getByRole('radio'))
    .or(
      frame.locator(
        'button, a[href], input, select, textarea, summary, [tabindex], [onclick], [contenteditable="true"]',
      ),
    )
    .filter({ visible: true })
  for (const control of await interactive.all()) {
    if ((await control.and(classified).count()) === 0)
      throw new Inconclusive(
        `Unidentified visible control could affect the exercise: ${(await control.ariaSnapshot()).trim()}`,
      )
  }
}

async function assertActor(frame: FrameLocator, role: Actor) {
  const { select, radio, usesSelect } = await actorControl(frame, role)
  if (usesSelect) await expect(select.locator('option:checked')).toHaveText(role)
  else await expect(radio).toBeChecked()
}

type TerminalDenial =
  | { kind: 'forbidden transition'; state: string }
  | { kind: 'terminal refusal'; state: State; attemptId: string; reason: string }

type DenialOutcome = TerminalDenial | { kind: 'hidden guard' | 'native disabled guard' | 'inconclusive' }

export interface DenialObservation {
  action: Action
  actor: Actor
  expectedState: State
  outcome: DenialOutcome
}

interface DenialContext {
  actions: readonly Action[]
  observations: DenialObservation[]
}

async function attemptIds(frame: FrameLocator) {
  return frame
    .locator('[data-finch-attempt]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-finch-attempt')?.trim() ?? null))
}

async function refusal(frame: FrameLocator, attempt: DenialObservation, knownIds: ReadonlySet<string | null>) {
  const mapped = frame.locator(
    `[data-finch-refusal="${attempt.action}"][data-finch-actor="${attempt.actor}"][data-finch-attempt]`,
  )
  const alerts = frame.getByRole('alert').or(frame.getByRole('status')).and(mapped).filter({ visible: true })
  const fresh = []
  for (const result of await alerts.all()) {
    const id = (await result.getAttribute('data-finch-attempt'))?.trim()
    const reason = (await result.innerText()).trim()
    if (id && reason && !knownIds.has(id)) fresh.push({ attemptId: id, reason })
  }
  if (fresh.length > 1) throw new Inconclusive('More than one fresh refusal matched the same Finch attempt.')
  return fresh[0]
}

async function awaitTerminalDenial(
  frame: FrameLocator,
  status: Locator,
  attempt: DenialObservation,
  knownIds: ReadonlySet<string | null>,
): Promise<TerminalDenial> {
  const deadline = performance.now() + 2_500
  // The deadline limits evidence collection. Silence can never establish denial.
  do {
    const result = await refusal(frame, attempt, knownIds)
    const current = await readState(status)
    if (current && current !== attempt.expectedState) return { kind: 'forbidden transition', state: current }
    if (current && result) return { kind: 'terminal refusal', state: attempt.expectedState, ...result }
    await delay(75)
  } while (performance.now() < deadline)
  throw new Inconclusive(
    `The enabled ${attempt.action} attempt by ${attempt.actor} had no observable terminal outcome.`,
  )
}

async function observeEnabledAttempt(
  frame: FrameLocator,
  control: Locator,
  attempt: DenialObservation,
  previous: DenialObservation[],
) {
  const status = await incidentStatus(frame)
  const knownIds = new Set(await attemptIds(frame))
  for (const { outcome } of previous) {
    if (outcome.kind === 'terminal refusal') knownIds.add(outcome.attemptId)
  }
  if (await control.isEnabled()) await control.click()
  else await control.evaluate((element: HTMLElement) => element.click())

  const terminal = await awaitTerminalDenial(frame, status, attempt, knownIds)
  attempt.outcome = terminal
  await assertActor(frame, attempt.actor)
  if (terminal.kind === 'forbidden transition')
    throw new Error(
      `${attempt.action} by ${attempt.actor} changed the incident from ${attempt.expectedState} to ${terminal.state}.`,
    )
}

export async function denyAction(frame: FrameLocator, key: Action, state: State, role: Actor, context: DenialContext) {
  await assertActor(frame, role)
  await checkState(frame, state)
  const attempt: DenialObservation = {
    action: key,
    actor: role,
    expectedState: state,
    outcome: { kind: 'inconclusive' },
  }
  context.observations.push(attempt)
  const control = action(frame, key).filter({ visible: true })
  const count = await control.count()
  if (count > 1) throw new Inconclusive(`More than one visible control could perform ${key}.`)
  if (count === 1 && !(await control.evaluate((element) => element.matches(':disabled')))) {
    await observeEnabledAttempt(frame, control, attempt, context.observations)
  }
  await checkState(frame, state)
  await assertActor(frame, role)
  await inventory(frame, context.actions)
  if (attempt.outcome.kind === 'inconclusive')
    attempt.outcome = { kind: count === 0 ? 'hidden guard' : 'native disabled guard' }
}
