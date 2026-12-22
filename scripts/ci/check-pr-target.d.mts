export declare const CONTRIBUTOR_BRANCH: "contributions";
export declare const MAINTAINER_ONLY_BRANCHES: readonly string[];
export type TargetCheckResult = { ok: boolean; message: string };
export declare function readMaintainers(configText: string): string[];
export declare function checkPrTarget(input: { baseRef: string; author: string; maintainers: readonly string[] }): TargetCheckResult;
export declare function checkFromFiles(input: { eventPath: string; configPath: string }): TargetCheckResult;
