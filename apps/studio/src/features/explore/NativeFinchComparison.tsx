import { useId, useState } from 'react'
import './native-finch-comparison.css'

/** These states represent a comparison on fixture data. They are never used as prototype versions. */
export function NativeFinchComparison({ mayAct }: { mayAct: () => boolean }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className="finch-comparison">
      <button
        type="button"
        className="pill"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          if (mayAct()) setOpen(!open)
        }}
      >
        Compare local workflows
      </button>
      {open && <Workflows id={id} mayAct={mayAct} />}
    </div>
  )
}

function Workflows({ id, mayAct }: { id: string; mayAct: () => boolean }) {
  return (
    <section id={id} className="finch-workflows" aria-labelledby={id + '-title'}>
      <h3 id={id + '-title'}>Local Finch simulation</h3>
      <p>MV Example Finch · 8% above plan</p>
      <div className="finch-workflow-cards">
        <ShoreQueue mayAct={mayAct} />
        <VesselResponse mayAct={mayAct} />
      </div>
    </section>
  )
}

function ShoreQueue({ mayAct }: { mayAct: () => boolean }) {
  const [assigned, setAssigned] = useState(false)
  const heading = useId()
  return (
    <section className="finch-workflow-card" aria-labelledby={heading}>
      <h4 id={heading}>A · Shore queue first</h4>
      <p>Shore analyst</p>
      <p role="status">{assigned ? 'Follow-up assigned' : 'Ready for shore assignment'}</p>
      <button
        type="button"
        className="pill"
        disabled={assigned}
        onClick={() => {
          if (mayAct()) setAssigned(true)
        }}
      >
        Assign follow-up
      </button>
    </section>
  )
}

function VesselResponse({ mayAct }: { mayAct: () => boolean }) {
  const [stage, setStage] = useState<'waiting' | 'acknowledged' | 'assigned'>('waiting')
  const heading = useId()
  return (
    <section className="finch-workflow-card" aria-labelledby={heading}>
      <h4 id={heading}>B1 · Vessel response first</h4>
      <p role="status">{VESSEL_STATUS[stage]}</p>
      <div className="finch-workflow-actions">
        <div>
          <p>Vessel team member</p>
          <button
            type="button"
            className="pill"
            disabled={stage !== 'waiting'}
            onClick={() => {
              if (mayAct()) setStage('acknowledged')
            }}
          >
            Acknowledge finding
          </button>
        </div>
        <div>
          <p>Shore analyst</p>
          <button
            type="button"
            className="pill"
            disabled={stage !== 'acknowledged'}
            onClick={() => {
              if (mayAct()) setStage('assigned')
            }}
          >
            Assign follow-up
          </button>
        </div>
      </div>
    </section>
  )
}

const VESSEL_STATUS = {
  waiting: 'Awaiting vessel response',
  acknowledged: 'Ready for shore assignment',
  assigned: 'Follow-up assigned',
}
