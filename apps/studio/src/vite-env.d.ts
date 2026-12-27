/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DEV_IDENTITIES?: string
  readonly VITE_DEV_PROJECT_ID?: string
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  /** Account providers enabled in Supabase Auth, comma-separated: "google,github". Empty offers email only. */
  readonly VITE_AUTH_PROVIDERS?: string
  /**
   * The Google OAuth web client Supabase Auth accepts ID tokens from: set, Google's own button signs in on the page
   * (docs/plans/google-identity-button.md); unset, the Google tile leaves for Supabase.
   */
  readonly VITE_GOOGLE_CLIENT_ID?: string
  /** Supabase Auth's passkey Relying Party ID ("sophia-ei.com"): passkeys are offered only on that domain. */
  readonly VITE_PASSKEY_RP_ID?: string
  /** API origin for a deployed Studio (e.g. https://sophia-next-api.onrender.com); empty in development. */
  readonly VITE_API_URL?: string
  /** "1" where the APIs proposed in issue #105 are answered (the fixture pages): their controls show (app/vision.ts). */
  readonly VITE_SOPHIA_VISION?: string
  /** "1" where the founder Explore API is available. Defaults to off. */
  readonly VITE_SOPHIA_MANAGED_EXPLORE?: string
  readonly VITE_SOPHIA_MANAGED_EXPLORE_PREVIEW_TRANSPORT?: string
  readonly VITE_SOPHIA_NATIVE_STATIC_DESIGN?: string
  readonly VITE_SOPHIA_CREATIVE_FLOW_RESOURCE_SIMULATION?: string
  readonly VITE_SOPHIA_CREATIVE_FLOW_ASK_SIMULATION?: string
  readonly VITE_SOPHIA_RETAINED_B2?: string
  readonly VITE_SOPHIA_CREATIVE_FLOW_LIVE_WORK?: string
  readonly VITE_SOPHIA_CREATIVE_FLOW_RESEARCH_EXPLORE?: string
  readonly VITE_SOPHIA_CREATIVE_FLOW_RESEARCH_ONE_USE?: string
  readonly VITE_SOPHIA_LOCAL_CREATIVE_FLOW?: string
  readonly VITE_SOPHIA_NATIVE_INTERACTIVE?: string
  readonly VITE_SOPHIA_NATIVE_INTERACTIVE_REVISION?: string
  readonly VITE_SOPHIA_PREVIEW_ORIGIN?: string
  readonly VITE_SOPHIA_CONVERSATIONS?: string
  readonly VITE_SOPHIA_CONVERSATION_INPUT_ADDRESSING?: string
  readonly VITE_SOPHIA_SOURCE_BOUND_WORK?: string
  /** "1" makes the Violet pilot available; a person turns it on in this browser (app/next.ts). */
  readonly VITE_SOPHIA_NEXT?: string
  /** "1" where A15's needs and A34's Updates are served: they show without the vision flag (app/attention.ts). */
  readonly VITE_SOPHIA_ATTENTION?: string
  /** "1" once A36's message corrections and withdrawals are deployed: the chat offers them (app/message-acts.ts). */
  readonly VITE_SOPHIA_MESSAGE_ACTS?: string
  /** "1" once A37's mentions are deployed: the chat offers them and Home lists them (app/mentions.ts). */
  readonly VITE_SOPHIA_MENTIONS?: string
  /** "1" once A38's project search is deployed: the project's head offers it (app/search.ts). */
  readonly VITE_SOPHIA_SEARCH?: string
  /** "1" where a research task's steps are read (proposed: the pilot's fixture page only): app/live-sources.ts. */
  readonly VITE_SOPHIA_LIVE_SOURCES?: string
  /** What Sophia makes is made on the board of its room (app/makings.ts): the pilot's page only. */
  readonly VITE_SOPHIA_MAKINGS?: string
  readonly VITE_SOPHIA_MAP_ASK?: string
  /** "1" where a project has its Map view (a prototype: the pilot's fixture page only): app/map.ts. */
  readonly VITE_SOPHIA_MAP?: string
  /** "1" once A39's human tasks are deployed: the brief lists them and reports make them (app/tasks.ts). */
  readonly VITE_SOPHIA_TASKS?: string
  /** "1" where A51's native resource catalog is read: the project's Resources view shows it (app/native-resources.ts). */
  readonly VITE_SOPHIA_NATIVE_RESOURCES?: string
  /** The Sentry project crash reports and feedback go to; unset, there are none (docs/plans/crash-feedback.md). */
  readonly VITE_SENTRY_DSN?: string
  /** Sentry's environment for this deploy; «production» unless set. */
  readonly VITE_SENTRY_ENVIRONMENT?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
