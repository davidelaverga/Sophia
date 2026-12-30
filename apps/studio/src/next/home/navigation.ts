// How a press on a Home card moves the signed-in app, without React: the same two paths Places' Home takes. A project's
// view opens at its record (a permission goes to the task that holds its wait: `withoutResources`, as SignedIn's own
// onOpenView does), and Sophia's reply opens the personal space.
import { withoutResources } from '../../api/needs.ts'
import type { NeedAt } from '../../api/needs.ts'
import type { View } from '../../app/route.ts'
import type { Destination } from './handlers.ts'

export type Move = { kind: 'place'; place: 'personal' } | { kind: 'project'; projectId: string; view: View; at: NeedAt }

export function moveFor(destination: Destination): Move {
  if (destination.kind === 'personal') return { kind: 'place', place: 'personal' }
  const where = withoutResources(destination.view, destination.at)
  return { kind: 'project', projectId: destination.projectId, view: where.view, at: where.at }
}
