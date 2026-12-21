import { readdir } from "node:fs/promises";
import { join, relative } from "node:path";

import {
  KNOWN_DOCS_LINK_EXCEPTIONS,
  checkMarkdownLinks,
} from "@/lib/docs/markdownLinks";

const IGNORED_DIRECTORIES = new Set([
  ".git",
  ".next",
  "node_modules",
  "dist-release",
  "coverage",
]);

async function collectMarkdownFiles(root: string, dir = root): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (IGNORED_DIRECTORIES.has(entry.name)) continue;
      files.push(...(await collectMarkdownFiles(root, path)));
    } else if (entry.isFile() && /\.mdx?$/i.test(entry.name)) {
      files.push(relative(root, path).replaceAll("\\", "/"));
    }
  }
  return files;
}

async function main(): Promise<void> {
  const rootDir = process.cwd();
  const files = (await collectMarkdownFiles(rootDir)).sort();
  const findings = checkMarkdownLinks({
    rootDir,
    files,
    exceptions: KNOWN_DOCS_LINK_EXCEPTIONS,
  });

  for (const finding of findings) {
    process.stdout.write(
      `${finding.file}:${finding.line}: ${finding.code} ${finding.link} - ${finding.detail}\n`,
    );
  }

  process.stdout.write(
    `Checked ${files.length} Markdown files: ${findings.length} broken link${findings.length === 1 ? "" : "s"} found.\n`,
  );

  if (findings.length > 0) process.exitCode = 1;
}

void main();
