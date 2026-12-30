// What the crash reports use of Sentry, and nothing else of it: asked for whole it brings the recording of sessions too, which they never make
// (docs/plans/home-lighter.md).
export { addEventProcessor, captureException, init, sendFeedback } from '@sentry/react'
