// Fails when a pull request from someone who is not a maintainer targets a
// branch that only maintainers may target (#901). Read-only: it reads the
// pull_request event file and the maintainer list, and prints a message.
// Contributor pull requests belong on `contributions`.
import { readFileSync } from "node:fs";
import process from "node:process";
import { pathToFileURL } from "node:url";

export const CONTRIBUTOR_BRANCH = "contributions";
export const MAINTAINER_ONLY_BRANCHES = Object.freeze(["development", "main"]);

export function readMaintainers(configText) {
  const config = JSON.parse(configText);
  if (!Array.isArray(config.maintainers) || !config.maintainers.every((name) => typeof name === "string" && name)) {
    throw new Error("pr-participant-guard.json must list maintainers as non-empty strings.");
  }
  return config.maintainers.map((name) => name.toLowerCase());
}

/** Decides whether a pull request targets an allowed branch. */
export function checkPrTarget({ baseRef, author, maintainers }) {
  const isMaintainer = maintainers.includes(String(author).toLowerCase());
  if (isMaintainer || !MAINTAINER_ONLY_BRANCHES.includes(baseRef)) {
    return { ok: true, message: `Target branch \`${baseRef}\` is allowed for ${author}.` };
  }
  return {
    ok: false,
    message: [
      `This pull request targets \`${baseRef}\`, but contributor pull requests must target \`${CONTRIBUTOR_BRANCH}\`.`,
      `Only maintainers open pull requests into ${MAINTAINER_ONLY_BRANCHES.map((b) => `\`${b}\``).join(" or ")} when they promote reviewed work.`,
      "",
      "To fix it, change the base branch. No new pull request is needed:",
      "1. Open this pull request on GitHub and select Edit next to the title.",
      `2. In the base branch menu, choose \`${CONTRIBUTOR_BRANCH}\` and confirm.`,
      `3. If GitHub reports conflicts, update your branch from \`${CONTRIBUTOR_BRANCH}\` and push again.`,
      "",
      "See docs/CONTRIBUTING.md for the branch workflow.",
    ].join("\n"),
  };
}

/** Reads the event and maintainer list from disk and returns the decision. */
export function checkFromFiles({ eventPath, configPath }) {
  const event = JSON.parse(readFileSync(eventPath, "utf8"));
  const pullRequest = event.pull_request;
  if (!pullRequest?.base?.ref || !pullRequest?.user?.login) {
    throw new Error("The event file does not describe a pull request.");
  }
  return checkPrTarget({
    baseRef: pullRequest.base.ref,
    author: pullRequest.user.login,
    maintainers: readMaintainers(readFileSync(configPath, "utf8")),
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = checkFromFiles({
      eventPath: process.env.GITHUB_EVENT_PATH,
      configPath: process.env.PR_GUARD_CONFIG ?? ".github/pr-participant-guard.json",
    });
    if (result.ok) {
      console.log(result.message);
    } else {
      console.log(`::error title=Wrong target branch::${result.message.split("\n")[0]}`);
      console.log(result.message);
      process.exitCode = 1;
    }
  } catch (error) {
    console.log(`::error title=Target branch check could not run::${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
