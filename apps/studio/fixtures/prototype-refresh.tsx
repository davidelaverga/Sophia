import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { tokenSubject } from '../src/app/auth-callback.ts'
import { CreativeFlowPilot, pilotExplore, useCreativeFlowPilot } from '../src/app/creative-flow-pilot.ts'
import type { Identity } from '../src/app/dev-identity.ts'
import { NativeBriefInteractive } from '../src/features/explore/NativeBriefInteractive.tsx'
import { NativeInteractiveRevision } from '../src/features/explore/NativeInteractiveRevision.tsx'
import { ProjectGoProvider, useProjectGo } from '../src/features/studio/project-go.tsx'
import { PROJECT } from './data.ts'
import { brief, research, rootBrief, rootRunId, saved, sessionId, version } from './prototype-refresh-data.ts'

const session: unknown = JSON.parse(localStorage.getItem('sb-127-auth-token') ?? 'null')
const token = session && typeof session === 'object' && 'access_token' in session ? session.access_token : null
if (typeof token !== 'string') throw new Error('Expected the fictional browser session')
const actorId = tokenSubject(token)
if (!actorId) throw new Error('Expected the fictional subject')
const identity: Identity = { name: 'Fictional account', role: 'editor', token }
const check = () => Promise.resolve(true)

function AddFixtureResearch() {
  const go = useProjectGo()
  return (
    <button type="button" onClick={() => go?.({ view: 'studio', brief: true, research })}>
      Use fixture Research
    </button>
  )
}

function Fixture({ account }: { account: string }) {
  const pilot = useCreativeFlowPilot(identity, PROJECT, true)
  const mayAct = () => pilotExplore(pilot.current())
  const [changed, setChanged] = useState(false)
  const viewedBrief = changed ? { ...brief, revision: brief.revision + 1 } : brief
  const viewedVersion = changed ? { ...version, manifestSha256: 'd'.repeat(64) } : version
  const feedback = changed
    ? { ...saved, target: { ...saved.target, manifestSha256: viewedVersion.manifestSha256 } }
    : saved
  return (
    <CreativeFlowPilot.Provider value={pilot}>
      <button type="button" onClick={() => setChanged(true)}>
        Change fixture Brief and B1
      </button>
      {pilotExplore(pilot.grant) && (
        <>
          <NativeBriefInteractive
            projectId={PROJECT}
            identity={identity}
            actorId={account}
            brief={viewedBrief}
            visible
            mayAct={mayAct}
          />
          <NativeInteractiveRevision
            at={{ account, part: 'managed-explore', project: PROJECT }}
            scope={{
              projectId: PROJECT,
              actorId: account,
              token: identity.token,
              sessionId,
              versionId: viewedVersion.id,
            }}
            version={viewedVersion}
            rootBrief={rootBrief}
            rootRunId={rootRunId}
            proof={{ viewId: feedback.target.viewId, check, checkApproval: check }}
            child={undefined}
            mayAct={mayAct}
            refresh={() => undefined}
            openVersion={() => undefined}
            saved={[feedback]}
            recent={feedback}
            hasSavedReceipt={(item) => item === feedback}
          />
        </>
      )}
    </CreativeFlowPilot.Provider>
  )
}

const root = document.getElementById('root')
if (!root) throw new Error('Missing fixture root')
createRoot(root).render(
  <QueryClientProvider client={new QueryClient()}>
    <ProjectGoProvider onHome={() => undefined} onShow={() => undefined} researchProjectId={PROJECT}>
      <AddFixtureResearch />
      <Fixture account={actorId} />
    </ProjectGoProvider>
  </QueryClientProvider>,
)
