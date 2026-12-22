"use client";

import React, { useEffect, useState } from "react";
import {
  applyThemeChoice,
  parseThemeChoice,
  readStoredTheme,
  saveThemeChoice,
  type ThemeChoice as Choice,
} from "@/lib/theme/themeChoice";

function browserStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** Device / Light / Dark choice for the shared header (#813). */
export function ThemeChoice() {
  // Starts at "device" so the server and first browser render match.
  const [choice, setChoice] = useState<Choice>("device");

  useEffect(() => {
    setChoice(readStoredTheme(browserStorage()));
  }, []);

  function handleChange(event: React.ChangeEvent<HTMLSelectElement>) {
    const next = parseThemeChoice(event.target.value);
    setChoice(next);
    applyThemeChoice(document.documentElement, next);
    saveThemeChoice(browserStorage(), next);
  }

  return (
    <label className="theme-choice" htmlFor="theme-choice">
      <span className="sr-only">Color mode</span>
      <select id="theme-choice" value={choice} onChange={handleChange}>
        <option value="device">Device</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
