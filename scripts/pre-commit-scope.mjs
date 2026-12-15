const PACKAGE_PATTERN = /^apps\/desarrollo-seguro\/(core|persistence|api|web|worker)\//u;
const DOCUMENTATION_PATTERN = /^(doc|agentic-guidelines)\/|\.md$/u;

/**
 * Decides which gates the pre-commit hook runs for the staged files.
 * - "none": only documentation changed; the full gate still runs on pre-push and in CI.
 * - "packages": only workspace packages changed; run them and their dependents.
 * - "full": anything else (root scripts, Dockerfile, lockfile, workflows…) can affect every package.
 */
export function selectPreCommitScope(stagedFiles) {
  const packages = new Set();
  for (const file of stagedFiles) {
    const match = PACKAGE_PATTERN.exec(file);
    if (match) {
      packages.add(match[1]);
    } else if (!DOCUMENTATION_PATTERN.test(file)) {
      return { kind: "full", packages: [] };
    }
  }
  if (packages.size === 0) return { kind: "none", packages: [] };
  return { kind: "packages", packages: [...packages].sort() };
}

export function packageFilterArguments(packages) {
  return packages.flatMap((name) => ["--filter", `...{./apps/desarrollo-seguro/${name}}`]);
}
