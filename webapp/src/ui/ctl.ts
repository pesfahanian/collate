/** Hooks that app.ts fills in, so screens can ask for a redraw or a save without importing app.ts (no import cycles). */
import type { CaseMeta } from "../store/casestore";
import type { Tab } from "./state";
export const ctl = {
  render: (() => {}) as () => void,
  persist: (async (_p: Partial<CaseMeta>) => {}) as (p: Partial<CaseMeta>) => Promise<void>,
  recompute: (() => {}) as () => void,
  go: ((_t: Tab) => {}) as (t: Tab) => void,
  read: (async () => {}) as () => Promise<void>,
  exportDocx: (async () => {}) as () => Promise<void>,
  exportCsv: (() => {}) as () => void,
  exportQuestions: (async () => {}) as () => Promise<void>,
};
