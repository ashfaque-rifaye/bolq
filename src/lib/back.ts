// One back stack for the whole app: on-screen back buttons, the Android back button and the
// browser back button all close the topmost layer (intro slide, setup step, sheet, overlay, tab)
// instead of leaving the app.

import { useEffect, useRef } from "react";

type Handler = () => void;
interface Entry { id: number; level: number; fn: () => Handler }
const stack: Entry[] = [];
let seq = 0;
let installed = false;

/** Layers, lowest to highest. A higher layer always handles back first. */
export const LAYER = { tab: 1, voice: 3, map: 4, live: 5, ticket: 6, onboarding: 8, intro: 9 } as const;

function top(): Entry | undefined {
  return [...stack].sort((a, b) => a.level - b.level || a.id - b.id)[stack.length - 1];
}

function install() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  history.pushState({ bolq: true }, "");
  window.addEventListener("popstate", () => {
    const t = top();
    if (t) {
      t.fn()();
      history.pushState({ bolq: true }, "");
    } else {
      history.back();
    }
  });
}

/** Register a back handler for a layer while `active`. */
export function useBack(handler: Handler, active: boolean, level: number) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    install();
    const id = ++seq;
    stack.push({ id, level, fn: () => ref.current });
    return () => {
      const i = stack.findIndex((x) => x.id === id);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [active, level]);
}
