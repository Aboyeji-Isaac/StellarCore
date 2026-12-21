"use client";

import Image from "next/image";
import Link from "next/link";
import React, { useEffect, useState } from "react";

type ThemeChoice = "device" | "light" | "dark";

type ProductHeaderProps = Readonly<{
  current: "home" | "dashboard" | "detail" | "insights";
  variant?: "overlay" | "solid";
}>;

const STORAGE_KEY = "stellarcore-theme";

function applyTheme(choice: ThemeChoice) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (choice === "device") {
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", choice);
  }
}

function readStoredTheme(): ThemeChoice {
  try {
    if (typeof window === "undefined") return "device";
    const value = window.localStorage.getItem(STORAGE_KEY);
    if (value === "light" || value === "dark" || value === "device") return value;
    return "device";
  } catch {
    // Blocked or unavailable storage falls back to the device preference.
    return "device";
  }
}

export function ProductHeader({
  current,
  variant = "solid",
}: ProductHeaderProps) {
  const [theme, setTheme] = useState<ThemeChoice>("device");

  useEffect(() => {
    const stored = readStoredTheme();
    setTheme(stored);
    applyTheme(stored);
  }, []);

  const handleThemeChange = (choice: ThemeChoice) => {
    setTheme(choice);
    applyTheme(choice);
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(STORAGE_KEY, choice);
      }
    } catch {
      // Blocked storage must not break navigation or rendering.
    }
  };

  return (
    <header className={`product-header product-header--${variant}`} data-nav>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <Link className="brand" href="/" aria-label="StellarCore home">
        <Image
          className="brand-logo"
          src="/StellarCore-logo.png"
          alt=""
          width={135}
          height={128}
          priority
          aria-hidden="true"
        />
        StellarCore
      </Link>
      <nav className="product-nav" aria-label="Primary navigation">
        {current === "home" ? (
          <a className="product-nav-secondary" href="#evidence-model">
            Evidence model
          </a>
        ) : (
          <Link href="/">Home</Link>
        )}
        <Link
          className="product-header-cta"
          href="/dashboard"
          aria-current={current === "dashboard" ? "page" : undefined}
        >
          Dashboard <span aria-hidden="true">↗</span>
        </Link>
        <label className="theme-choice" htmlFor="theme-choice">
          <span className="sr-only">Color mode</span>
          <select
            id="theme-choice"
            value={theme}
            onChange={(event) => handleThemeChange(event.target.value as ThemeChoice)}
            aria-label="Color mode"
          >
            <option value="device">Device</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
      </nav>
    </header>
  );
}