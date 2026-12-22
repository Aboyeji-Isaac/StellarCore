"use client";

import { useState, type ReactNode } from "react";

export function MembershipBin({
  id,
  title,
  children,
}: Readonly<{ id: string; title: ReactNode; children?: ReactNode }>) {
  const [open, setOpen] = useState(true);
  return (
    <div id={id} className="mt-8 space-y-6">
      <h2 id={`${id}-heading`} className="text-lg font-medium text-[var(--accent)]">
        <button
          type="button"
          className="text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
          aria-expanded={open}
          aria-controls={`${id}-content`}
          onClick={() => setOpen((value) => !value)}
        >
          {title}
        </button>
      </h2>
      <div id={`${id}-content`} className="space-y-3" hidden={!open}>
        {children}
      </div>
    </div>
  );
}
