import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { tokenSubject } from '../src/app/auth-callback.ts'
import { CreativeFlowPilot, useCreativeFlowPilot } from '../src/app/creative-flow-pilot.ts'
import type { Identity } from '../src/app/dev-identity.ts'
import { NativeInteractiveWorkQuestion } from '../src/features/explore/NativeInteractiveWorkQuestion.tsx'
import { ProjectGoProvider } from '../src/features/studio/project-go.tsx'
import { PROJECT } from './data.ts'

const session: unknown = JSON.parse(localStorage.getItem('sb-127-auth-token') ?? 'null')
const token = session && typeof session === 'object' && 'access_token' in session ? session.access_token : null
if (typeof token !== 'string') throw new Error('Expected the fictional browser session')
const actorId = tokenSubject(token)
if (!actorId) throw new Error('Expected the fictional subject')
const identity: Identity = { name: 'Fictional account', role: 'editor', token }

const versionId =
  new URLSearchParams(location.search).get('revision') === 'other'
    ? '00000000-0000-4000-8000-000000000428'
    : '00000000-0000-4000-8000-000000000427'
const check = () => Promise.resolve(true)

function Fixture({ account }: { account: string }) {
  const pilot = useCreativeFlowPilot(identity, PROJECT, true)
  return (
    <CreativeFlowPilot.Provider value={pilot}>
      <ProjectGoProvider onShow={() => undefined} onHome={() => undefined}>
        <NativeInteractiveWorkQuestion
          account={account}
          scope={{
            actorId: account,
            projectId: PROJECT,
            sessionId: '00000000-0000-4000-8000-000000000426',
            versionId,
            manifestSha256: 'a'.repeat(64),
            token: identity.token,
          }}
          proof={{ viewId: '00000000-0000-4000-8000-000000000429', check, checkApproval: check }}
          related={{ runId: '00000000-0000-4000-8000-000000000430', stage: 'queued' }}
          mayAct={() => true}
          checkRelated={() => true}
          attemptNumber={() => 1}
        />
      </ProjectGoProvider>
    </CreativeFlowPilot.Provider>
  )
}

const root = document.getElementById('root')
if (!root) throw new Error('Missing fixture root')
createRoot(root).render(
  <QueryClientProvider client={new QueryClient()}>
    <Fixture account={actorId} />
  </QueryClientProvider>,
)
