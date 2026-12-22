import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import {
  KNOWN_DOCS_LINK_EXCEPTIONS,
  checkMarkdownLinks,
  extractHeadingSlugs,
} from "@/lib/docs/markdownLinks";

function withFixture(
  files: Record<string, string>,
  run: (rootDir: string, markdownFiles: string[]) => void,
): void {
  const rootDir = mkdtempSync(join(tmpdir(), "stellarcore-docs-"));
  try {
    for (const [path, content] of Object.entries(files)) {
      const absolute = join(rootDir, path);
      mkdirSync(dirname(absolute), { recursive: true });
      writeFileSync(absolute, content, "utf8");
    }
    const markdownFiles = Object.keys(files).filter((path) => /\.mdx?$/i.test(path));
    run(rootDir, markdownFiles);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
}

test("valid relative file, heading, encoded, and folder links pass", () => {
  withFixture(
    {
      "README.md": "# Project\n\n## Getting Started\n\nSee [start](docs/guide.md#the-guide).\n",
      "docs/guide.md": "# Guide\n\n## The Guide\n\nText.\n",
      "docs/my guide.md": "# Spaced\n\n### Some Heading\n",
      "public/data.txt": "placeholder\n",
      "docs/links.md": [
        "# Links",
        "",
        "[guide](guide.md#the-guide)",
        "[encoded](my%20guide.md#some-heading)",
        "[folder](../public/)",
        "[folder without slash](../public)",
      ].join("\n"),
    },
    (rootDir, markdownFiles) => {
      assert.deepEqual(checkMarkdownLinks({ rootDir, files: markdownFiles }), []);
    },
  );
});

test("missing file link is reported with file, line, and link", () => {
  withFixture(
    {
      "docs/index.md": "# Index\n\n[missing](does-not-exist.md)\n",
    },
    (rootDir, markdownFiles) => {
      const findings = checkMarkdownLinks({ rootDir, files: markdownFiles });
      assert.equal(findings.length, 1);
      assert.equal(findings[0]?.file, "docs/index.md");
      assert.equal(findings[0]?.line, 3);
      assert.equal(findings[0]?.link, "does-not-exist.md");
      assert.equal(findings[0]?.code, "MISSING_FILE");
    },
  );
});

test("missing heading in an existing file is reported", () => {
  withFixture(
    {
      "docs/index.md": "# Index\n\n[bad](target.md#no-such-heading)\n",
      "docs/target.md": "# Target\n\n## Existing Heading\n",
    },
    (rootDir, markdownFiles) => {
      const findings = checkMarkdownLinks({ rootDir, files: markdownFiles });
      assert.equal(findings.length, 1);
      assert.equal(findings[0]?.code, "MISSING_HEADING");
      assert.equal(findings[0]?.line, 3);
      assert.equal(findings[0]?.link, "target.md#no-such-heading");
    },
  );
});

test("repeated headings receive unique suffixes", () => {
  assert.deepEqual(
    [...extractHeadingSlugs("# One\n\n## Repeat\n\n## Repeat\n\n## Repeat\n")],
    ["one", "repeat", "repeat-1", "repeat-2"],
  );
  withFixture(
    {
      "docs/index.md": [
        "# Index",
        "",
        "[first](target.md#repeat)",
        "[second](target.md#repeat-1)",
        "[third](target.md#repeat-2)",
      ].join("\n"),
      "docs/target.md": "# Target\n\n## Repeat\n\n## Repeat\n",
    },
    (rootDir, markdownFiles) => {
      const findings = checkMarkdownLinks({ rootDir, files: markdownFiles });
      assert.equal(findings.length, 1);
      assert.equal(findings[0]?.link, "target.md#repeat-2");
      assert.equal(findings[0]?.code, "MISSING_HEADING");
    },
  );
});

test("links inside fenced code blocks and inline code are ignored", () => {
  withFixture(
    {
      "docs/index.md": [
        "# Index",
        "",
        "```markdown",
        "[ignored](missing-fenced.md#missing-heading)",
        "```",
        "",
        "~~~",
        "[ignored](missing-tilde.md)",
        "~~~",
        "",
        "Inline `[ignored](missing-inline.md)` example.",
      ].join("\n"),
    },
    (rootDir, markdownFiles) => {
      assert.deepEqual(checkMarkdownLinks({ rootDir, files: markdownFiles }), []);
    },
  );
});

test("external links are ignored and no network is used", () => {
  withFixture(
    {
      "docs/index.md": "# Index\n\n[site](https://example.com/page#missing)\n",
    },
    (rootDir, markdownFiles) => {
      assert.deepEqual(checkMarkdownLinks({ rootDir, files: markdownFiles }), []);
    },
  );
});

test("known exception allows a missing file but fails once the file exists", () => {
  const exceptions = [
    {
      file: "README.md",
      target: "LICENSE",
      reason: "temporary test exception",
    },
  ];
  const readme = "# Readme\n\nMIT — see [LICENSE](LICENSE).\n";

  withFixture({ "README.md": readme }, (rootDir, markdownFiles) => {
    assert.deepEqual(
      checkMarkdownLinks({ rootDir, files: markdownFiles, exceptions }),
      [],
    );
    assert.equal(
      checkMarkdownLinks({ rootDir, files: markdownFiles }).length,
      1,
    );
  });

  withFixture(
    { "README.md": readme, LICENSE: "MIT\n" },
    (rootDir, markdownFiles) => {
      const findings = checkMarkdownLinks({
        rootDir,
        files: markdownFiles,
        exceptions,
      });
      assert.equal(findings.length, 1);
      assert.equal(findings[0]?.code, "OBSOLETE_EXCEPTION");
      assert.equal(findings[0]?.file, "README.md");
      assert.equal(findings[0]?.link, "LICENSE");
    },
  );
});

test("repository exception list targets the README LICENSE link while missing", () => {
  assert.deepEqual(
    KNOWN_DOCS_LINK_EXCEPTIONS.map((item) => [item.file, item.target]),
    [["README.md", "LICENSE"]],
  );
});
