/**
 * The few settings that are meant to be edited by hand.
 * Nothing here is a secret. The reading key is injected at build time (see vite.config.ts) and is never written to a file.
 */
export const APP_NAME = "Collate";

/** The one model setting: <provider>:<model id>. The first part says who is called (openrouter or gemini). */
export const READER = "openrouter:google/gemini-3.5-flash-lite";

/** Plain name of the company that actually reads the pages with this model, shown on the Start screen.
 *  OpenRouter reports the real one per call ("served by"); this is the name to confirm before anyone outside sees the app. */
export const PROVIDER_NAME = "Google (Vertex AI)";
/** Set to true once the name above has been checked. The production build prints a loud warning while this is false. */
export const PROVIDER_CONFIRMED = false;

/** false: the demo reads the sample case only ("Choose a folder" is replaced by the sample case).
 *  true: the person may choose their own folder. Keep false until the provider terms are confirmed. */
export const ALLOW_REAL_FILES = false;

/** Injected at build time from the untracked .env file (VITE_OPENROUTER_API_KEY). Empty in a dev run without a key. */
export const READ_KEY: string = (import.meta.env?.VITE_OPENROUTER_API_KEY as string | undefined)?.trim() ?? "";
