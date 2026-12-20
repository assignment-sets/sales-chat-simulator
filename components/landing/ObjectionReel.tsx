"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useInView } from "motion/react";
import { Pause, Play } from "lucide-react";

const rows = [
  ["Just send me an email.", "It’s too expensive.", "We’re happy with our current vendor.", "Why switch now?"],
  ["I need to talk to my team.", "Maybe next quarter.", "Can you do better on price?", "We’ve tried this before."],
  ["We’re building it internally.", "What’s the catch?", "I need to think about it.", "We don’t have the budget."],
];

export function ObjectionReel({ children }: { children: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  const inView = useInView(section);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const sync = () => setVisible(!document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  return (
    <section
      ref={section}
      className="objections"
      aria-labelledby="objections-heading"
      data-running={visible && inView && !paused}
    >
      <div className="objections-art" aria-hidden="true">{children}</div>
      <h2 id="objections-heading" className="public-heading relative text-[clamp(2rem,4vw,3.5rem)] font-semibold leading-tight tracking-[-0.045em]">
        Sound familiar?
      </h2>
      <p className="relative mt-3 px-6 text-balance text-[var(--ink-on-dark-secondary)] sm:text-lg">
        Practice the objections you’ll hear on your next call.
      </p>
      <ul className="objections-list">
        {rows.flat().map((line) => <li key={line}>“{line}”</li>)}
      </ul>
      <div className="objections-reel" aria-hidden="true">
        {rows.map((row) => (
          <div className="objections-track" key={row[0]}>
            {[0, 1].map((copy) => (
              <div key={copy}>
                {row.map((line) => <span key={line}>“{line}”</span>)}
              </div>
            ))}
          </div>
        ))}
      </div>
      <button
        className="objections-control public-focus"
        type="button"
        aria-label={paused ? "Play buyer objections" : "Pause buyer objections"}
        onClick={() => setPaused(!paused)}
      >
        {paused ? <Play size={16} fill="currentColor" aria-hidden /> : <Pause size={16} fill="currentColor" aria-hidden />}
      </button>
    </section>
  );
}
