/**
 * Device / Light / Dark color mode (#813).
 *
 * "device" follows the visitor's system setting through the CSS media query.
 * "light" and "dark" set `data-theme` on <html>. The choice is remembered in
 * localStorage when the browser allows it. Blocked storage falls back to the
 * device setting and never breaks the page.
 */

export const THEME_CHOICES = ["device", "light", "dark"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export const THEME_STORAGE_KEY = "stellarcore-theme";

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "setItem">;
type ThemeRoot = Pick<HTMLElement, "setAttribute" | "removeAttribute">;

export function parseThemeChoice(value: unknown): ThemeChoice {
  return value === "light" || value === "dark" || value === "device" ? value : "device";
}

export function readStoredTheme(storage: ReadableStorage | undefined): ThemeChoice {
  try {
    return parseThemeChoice(storage?.getItem(THEME_STORAGE_KEY));
  } catch {
    return "device";
  }
}

/** Saves the choice; returns false when storage is unavailable or blocked. */
export function saveThemeChoice(storage: WritableStorage | undefined, choice: ThemeChoice): boolean {
  try {
    if (!storage) return false;
    storage.setItem(THEME_STORAGE_KEY, choice);
    return true;
  } catch {
    return false;
  }
}

export function applyThemeChoice(root: ThemeRoot, choice: ThemeChoice): void {
  if (choice === "device") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
}

/**
 * Runs in <head> before the page paints, so a saved choice never flashes the
 * wrong mode. It mirrors readStoredTheme and applyThemeChoice and is rendered
 * with the request's CSP nonce.
 */
export const EARLY_THEME_SCRIPT =
  `(function(){try{var c=null;try{c=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});}catch(e){}` +
  `var r=document.documentElement;if(c==="light"||c==="dark"){r.setAttribute("data-theme",c);}` +
  `else{r.removeAttribute("data-theme");}}catch(e){}})();`;
