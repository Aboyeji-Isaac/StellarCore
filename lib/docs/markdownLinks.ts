import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";

export type DocsLinkFindingCode =
  | "MISSING_FILE"
  | "MISSING_HEADING"
  | "OBSOLETE_EXCEPTION";

export type DocsLinkFinding = Readonly<{
  file: string;
  line: number;
  link: string;
  code: DocsLinkFindingCode;
  detail: string;
}>;

export type DocsLinkException = Readonly<{
  file: string;
  target: string;
  reason: string;
}>;

/**
 * Known missing repository targets that are temporarily allowed.
 * An exception fails as soon as its target exists so that it is removed.
 */
export const KNOWN_DOCS_LINK_EXCEPTIONS: readonly DocsLinkException[] = [
  {
    file: "README.md",
    target: "LICENSE",
    reason: "The LICENSE file is not present in the repository yet.",
  },
];

const EXTERNAL_SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const FENCE_OPEN = /^\s{0,3}(`{3,}|~{3,})/;

function slugifyHeading(text: string): string {
  let value = text.trim();
  value = value.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  value = value.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
  value = value.replace(/`/g, "");
  value = value.toLowerCase();
  value = value.replace(/[^\p{L}\p{N}\s_-]/gu, "");
  value = value.replace(/\s/g, "-");
  return value;
}

export function extractHeadingSlugs(markdown: string): Set<string> {
  const slugs = new Set<string>();
  const lines = markdown.split(/\r?\n/);
  let fence: string | null = null;

  for (const line of lines) {
    const fenceMatch = line.match(FENCE_OPEN);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? "";
      if (fence === null) {
        fence = marker[0] ?? "`";
        continue;
      }
      if (marker[0] === fence && marker.length >= fence.length) {
        fence = null;
        continue;
      }
      continue;
    }
    if (fence !== null) continue;

    const heading = line.match(/^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/);
    if (!heading) continue;
    const base = slugifyHeading(heading[1] ?? "");
    if (!base) continue;
    let candidate = base;
    let suffix = 1;
    while (slugs.has(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
    slugs.add(candidate);
  }

  return slugs;
}

function skipInlineCode(line: string, start: number): number {
  let runLength = 0;
  while (line[start + runLength] === "`") runLength += 1;
  const close = line.indexOf("`".repeat(runLength), start + runLength);
  if (close === -1) return start + runLength;
  return close + runLength;
}

function findClosingBracket(line: string, start: number): number {
  let depth = 1;
  for (let index = start; index < line.length; index += 1) {
    const char = line[index];
    if (char === "\\") {
      index += 1;
      continue;
    }
    if (char === "`") {
      index = skipInlineCode(line, index) - 1;
      continue;
    }
    if (char === "[") depth += 1;
    if (char === "]") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function findClosingParen(line: string, start: number): number {
  let depth = 1;
  for (let index = start; index < line.length; index += 1) {
    const char = line[index];
    if (char === "\\") {
      index += 1;
      continue;
    }
    if (char === "(") depth += 1;
    if (char === ")") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function parseTarget(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("<")) {
    const end = trimmed.indexOf(">");
    return end === -1 ? trimmed.slice(1) : trimmed.slice(1, end);
  }
  const titleMatch = trimmed.match(/\s+(?:"[^"]*"|'[^']*'|\([^)]*\))$/);
  const withoutTitle = titleMatch ? trimmed.slice(0, titleMatch.index) : trimmed;
  return withoutTitle.trim();
}

export function extractMarkdownLinks(
  markdown: string,
): Array<Readonly<{ line: number; target: string }>> {
  const links: Array<Readonly<{ line: number; target: string }>> = [];
  const lines = markdown.split(/\r?\n/);
  let fence: { char: string; length: number } | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const fenceMatch = line.match(FENCE_OPEN);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? "";
      if (fence === null) {
        fence = { char: marker[0] ?? "`", length: marker.length };
        continue;
      }
      if (marker[0] === fence.char && marker.length >= fence.length) {
        fence = null;
        continue;
      }
      continue;
    }
    if (fence !== null) continue;

    for (let cursor = 0; cursor < line.length; cursor += 1) {
      const char = line[cursor];
      if (char === "\\") {
        cursor += 1;
        continue;
      }
      if (char === "`") {
        cursor = skipInlineCode(line, cursor) - 1;
        continue;
      }
      const isImage = char === "!" && line[cursor + 1] === "[";
      const isLink = char === "[";
      if (!isImage && !isLink) continue;

      const bracketStart = isImage ? cursor + 1 : cursor;
      const labelEnd = findClosingBracket(line, bracketStart + 1);
      if (labelEnd === -1) continue;
      if (line[labelEnd + 1] !== "(") {
        cursor = labelEnd;
        continue;
      }
      const parenEnd = findClosingParen(line, labelEnd + 2);
      if (parenEnd === -1) continue;
      const target = parseTarget(line.slice(labelEnd + 2, parenEnd));
      if (target) links.push(Object.freeze({ line: index + 1, target }));
      cursor = parenEnd;
    }
  }

  return links;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function toRepoRelative(rootDir: string, absolutePath: string): string | null {
  const root = normalize(rootDir).replaceAll("\\", "/");
  const candidate = normalize(absolutePath).replaceAll("\\", "/");
  const prefix = root.endsWith("/") ? root : `${root}/`;
  if (!candidate.startsWith(prefix)) return null;
  return candidate.slice(prefix.length);
}

function resolveTarget(rootDir: string, fromFile: string, rawPath: string): string | null {
  const decoded = safeDecode(rawPath);
  if (decoded.startsWith("/")) {
    return toRepoRelative(rootDir, normalize(join(rootDir, decoded.slice(1))));
  }
  const fromDir = dirname(fromFile);
  const joined = normalize(join(rootDir, fromDir, decoded));
  return toRepoRelative(rootDir, joined);
}

export function checkMarkdownLinks(input: Readonly<{
  rootDir: string;
  files: readonly string[];
  exceptions?: readonly DocsLinkException[];
}>): DocsLinkFinding[] {
  const { rootDir } = input;
  const exceptions = input.exceptions ?? [];
  const findings: DocsLinkFinding[] = [];
  const headingCache = new Map<string, Set<string>>();
  const files = [...input.files]
    .map((file) => file.replaceAll("\\", "/").replace(/^\.\//, ""))
    .sort();

  const headingsFor = (relativePath: string): Set<string> => {
    const cached = headingCache.get(relativePath);
    if (cached) return cached;
    const markdown = readFileSync(join(rootDir, relativePath), "utf8");
    const slugs = extractHeadingSlugs(markdown);
    headingCache.set(relativePath, slugs);
    return slugs;
  };

  for (const file of files) {
    const markdown = readFileSync(join(rootDir, file), "utf8");
    const links = extractMarkdownLinks(markdown);

    for (const { line, target } of links) {
      if (target.startsWith("//") || EXTERNAL_SCHEME.test(target)) continue;

      const hashIndex = target.indexOf("#");
      const rawPath = hashIndex === -1 ? target : target.slice(0, hashIndex);
      const rawFragment = hashIndex === -1 ? "" : target.slice(hashIndex + 1);
      const pathPart = rawPath.split("?")[0] ?? "";

      const matchingException = exceptions.find(
        (exception) => exception.file === file && exception.target === target,
      );

      let resolved: string | null;
      let exists = false;
      let isDirectory = false;

      if (pathPart === "") {
        resolved = file;
        exists = true;
      } else {
        resolved = resolveTarget(rootDir, file, pathPart);
        if (resolved !== null) {
          const absolute = join(rootDir, resolved);
          exists = existsSync(absolute);
          isDirectory = exists && statSync(absolute).isDirectory();
        }
      }

      if (matchingException) {
        if (exists) {
          findings.push(Object.freeze({
            file,
            line,
            link: target,
            code: "OBSOLETE_EXCEPTION",
            detail:
              `Known exception for ${matchingException.target} must be removed because the target now exists (${matchingException.reason})`,
          }));
        }
        continue;
      }

      if (resolved === null || !exists) {
        findings.push(Object.freeze({
          file,
          line,
          link: target,
          code: "MISSING_FILE",
          detail: `Target file does not exist${resolved ? `: ${resolved}` : `: ${target}`}`,
        }));
        continue;
      }

      if (isDirectory || rawFragment === "") continue;

      if (!/\.mdx?$/i.test(resolved)) continue;
      const fragment = safeDecode(rawFragment);
      const slugs = headingsFor(resolved);
      if (!slugs.has(fragment)) {
        findings.push(Object.freeze({
          file,
          line,
          link: target,
          code: "MISSING_HEADING",
          detail: `Heading fragment "#${fragment}" was not found in ${resolved}`,
        }));
      }
    }
  }

  return findings;
}
