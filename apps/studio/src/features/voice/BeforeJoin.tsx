// What a join would turn on, beside Join and before it (docs/plans/room-says.md): the microphone as it was left on this device and the
// camera off, as ever, seen as they are and changed with a press. Nothing is sent from here: they are only what the join will do.
import { Toggle } from './DockToggle.tsx'
import { setCameraNext, useCameraNext } from './camera-next.ts'
import { DOCK, NOBODY_IN } from './dock-words.ts'
import { rememberMic, useMicOnJoin } from './mic-preference.ts'

/** `empty`: nobody is in the call, as far as it is known. */
export function BeforeJoin({ empty }: { empty: boolean }) {
  const [mic, camera] = [useMicOnJoin(), useCameraNext()]
  return (
    <span className="dock-before" role="group" aria-label="When you join">
      {empty && (
        <span className="dock-lead">
          {NOBODY_IN.is}
          <span className="dock-tells"> {NOBODY_IN.tells}</span>
        </span>
      )}
      <span className="dock-lead" data-with>
        You’ll join with
      </span>
      <Toggle
        on={mic}
        label="Microphone when you join"
        said={DOCK.mic(mic)}
        icons={['mic', 'micOff']}
        onToggle={() => rememberMic(!mic)}
      />
      <Toggle
        on={camera}
        label="Camera when you join"
        said={DOCK.camera(camera)}
        icons={['camera', 'cameraOff']}
        onToggle={() => setCameraNext(!camera)}
      />
    </span>
  )
}
