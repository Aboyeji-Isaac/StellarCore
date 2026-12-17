
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const routes = [
  {
    name: "landing page",
    path: "/",
  },
  {
    name: "dashboard",
    path: "/dashboard",
  },
] as const;

for (const route of routes) {
  test(`${route.name} has no unapproved axe-core violations`, async ({
    page,
  }) => {
    await page.goto(route.path);
    await page.locator("body").waitFor();

    const accessibilityResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"])
      .analyze();

    const violationReport = accessibilityResults.violations.map(
      (violation) => ({
        id: violation.id,
        impact: violation.impact,
        description: violation.description,
        help: violation.help,
        helpUrl: violation.helpUrl,
        nodes: violation.nodes.map((node) => ({
          target: node.target,
          html: node.html,
          failureSummary: node.failureSummary,
        })),
      }),
    );

    expect(
      violationReport,
      `Accessibility violations found on ${route.path}:\n${JSON.stringify(
        violationReport,
        null,
        2,
      )}`,
    ).toEqual([]);
  });
}
