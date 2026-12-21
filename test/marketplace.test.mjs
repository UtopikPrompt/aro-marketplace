import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  marketplacePath,
  validateMarketplace,
  validateMarketplaceFile,
} from "../scripts/validate.mjs";
import {
  compareSemver,
  fetchPluginVersion,
  rejectLowerVersion,
  setCatalogVersion,
} from "../scripts/sync-marketplace.mjs";

const marketplace = JSON.parse(fs.readFileSync(marketplacePath, "utf8"));
const p7DistributionCompatibility = JSON.parse(
  fs.readFileSync(
    "test/fixtures/p7DistributionCompatibility.fixture.json",
    "utf8",
  ),
);
const packageManifest = JSON.parse(fs.readFileSync("package.json", "utf8"));
const packageLock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));

test("catalog contains the three separate native Aro plugins", () => {
  assert.equal(validateMarketplaceFile().length, 0);
  assert.deepEqual(
    marketplace.plugins.map(({ name, source }) => [name, source.repo]),
    [
      ["aro-agents", "UtopikPrompt/aro-agents-for-copilot"],
      ["aro-skills", "UtopikPrompt/aro-skills-for-copilot"],
      ["aro-agent-monitor", "UtopikPrompt/aro-canvas-for-copilot"],
    ],
  );
});

test("catalog does not classify the management extension as a native plugin", () => {
  assert.equal(
    marketplace.plugins.some(
      (plugin) => plugin.source?.repo === "UtopikPrompt/aro-mgmt-for-copilot",
    ),
    false,
  );

  const invalidCatalog = structuredClone(marketplace);
  invalidCatalog.plugins.push({
    name: "aro-mgmt",
    source: {
      source: "github",
      repo: "UtopikPrompt/aro-mgmt-for-copilot",
    },
  });
  assert.ok(
    validateMarketplace(invalidCatalog).some((failure) =>
      failure.includes("VS Code extension"),
    ),
  );
});

test("P7 fixture mirrors the native marketplace distribution catalog", () => {
  assert.equal(p7DistributionCompatibility.phase, "P7");
  assert.deepEqual(
    p7DistributionCompatibility.nativePlugins,
    marketplace.plugins,
  );
});

test("P7 rejects management and evolution extension marketplace IDs", () => {
  const pluginNames = new Set(marketplace.plugins.map(({ name }) => name));
  const pluginRepositories = new Set(
    marketplace.plugins.map(({ source }) => source.repo),
  );

  assert.deepEqual(
    p7DistributionCompatibility.rejectedExtensionCandidates.map(
      ({ id }) => id,
    ),
    ["aro-mgmt", "aro-evolution"],
  );
  for (const candidate of p7DistributionCompatibility.rejectedExtensionCandidates) {
    assert.equal(pluginNames.has(candidate.id), false);
    assert.equal(pluginRepositories.has(candidate.repo), false);
  }
});

test("P7 native catalog discovery has no install or runtime implications", () => {
  assert.deepEqual(p7DistributionCompatibility.catalogDiscovery, {
    meansInstall: false,
    meansAuthentication: false,
    meansPromotion: false,
    meansActivation: false,
  });
});

test("catalog plugin versions use exact SemVer", () => {
  const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
  assert.match(marketplace.metadata.version, semver);
  for (const plugin of marketplace.plugins) assert.match(plugin.version, semver);
});

test("tooling package versions are consistent", () => {
  assert.equal(packageLock.version, packageManifest.version);
  assert.equal(packageLock.packages[""].version, packageManifest.version);
  assert.equal(marketplace.metadata.version, packageManifest.version);
});

test("catalog and plugin versions reject downgrades", () => {
  assert.equal(compareSemver("1.2.3", "1.2.2"), 1);
  const correction = structuredClone(marketplace);
  const currentCatalogVersion = correction.metadata.version;
  const downgradeVersion = "0.0.0";
  assert.ok(compareSemver(currentCatalogVersion, downgradeVersion) > 0);
  assert.throws(
    () => setCatalogVersion(correction, downgradeVersion),
    (error) => {
      assert.equal(
        error.message,
        `catalog downgrade rejected: ${currentCatalogVersion} -> ${downgradeVersion}`,
      );
      return true;
    },
  );
  assert.throws(() => setCatalogVersion(correction, "invalid"), /exact SemVer/);
  for (const plugin of marketplace.plugins) {
    assert.throws(
      () => rejectLowerVersion(marketplace, `${plugin.name} plugin`, "1.0.0", "0.9.0"),
      /downgrade rejected/,
    );
  }
});

test("plugin versions are independent from catalog version", () => {
  assert.doesNotThrow(() =>
    rejectLowerVersion(marketplace, "aro-skills plugin", "0.0.4", "0.0.5"),
  );
  assert.ok(compareSemver("0.0.7", "0.0.5") > 0);
});

test("explicit canvas version must exist in the canvas source repository", async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls = [];
  globalThis.fetch = async (url) => {
    requestedUrls.push(url);
    return { ok: false, status: 404 };
  };

  try {
    await assert.rejects(
      fetchPluginVersion(
        "aro-agent-monitor",
        "aro-canvas-for-copilot",
        "9.9.9",
      ),
      /Unable to fetch .*\/releases\/tags\/v9\.9\.9: 404/,
    );
    assert.deepEqual(requestedUrls, [
      "https://api.github.com/repos/UtopikPrompt/aro-canvas-for-copilot/releases/tags/v9.9.9",
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("README documents the extension compatibility boundary", () => {
  const readme = fs.readFileSync("README.md", "utf8");
  assert.match(readme, /Aro Management repository is intentionally \*\*not\*\*/);
  assert.match(readme, /separately as an extension/);
  assert.match(readme, /aro-agent-monitor/);
  assert.match(readme, /references-only catalog/);
  assert.match(readme, /Behavioral guidance remains in[\s\n]+the source agent, skill, and canvas repositories/);
  assert.doesNotMatch(readme, /Treat unexpected file\/worktree changes/i);
});

test("P7 distribution evidence documents the marketplace boundary", () => {
  const readme = fs.readFileSync("README.md", "utf8");
  const evidence = fs.readFileSync("docs/p7-distribution.md", "utf8");

  assert.match(readme, /P7 distribution evidence/);
  assert.match(evidence, /aro-mgmt/);
  assert.match(evidence, /aro-evolution/);
  assert.match(evidence, /install, authentication, promotion, or activation/);
  assert.match(evidence, /catalog, versions, and workflows remain unchanged/);
});

test("release workflow is manually triggered and creates an exact release", () => {
  const workflow = fs.readFileSync(".github/workflows/release.yml", "utf8");
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /catalog_version:/);
  assert.match(workflow, /canvas_version:/);
  assert.match(workflow, /required:\s*false/);
  assert.match(workflow, /Number\(match\[3\]\)\s*\+\s*1/);
  assert.match(workflow, /Create GitHub Release/);
});

test("explicit catalog input overrides resolved or auto catalog version", () => {
  const workflow = fs.readFileSync(".github/workflows/release.yml", "utf8");
  const resolveInput = workflow.match(
    /- name: Resolve inputs[\s\S]*?(?=\n      - name:)/,
  )?.[0];
  const checkTag = workflow.match(
    /- name: Check for existing tag[\s\S]*?(?=\n      - name:)/,
  )?.[0];

  assert.ok(resolveInput);
  assert.match(resolveInput, /if \[ -n "\$CATALOG_INPUT" \]/);
  const explicitBranch = resolveInput.match(
    /if \[ -n "\$CATALOG_INPUT" \]; then([\s\S]*?)\n\s*else\n/,
  )?.[1];
  assert.ok(explicitBranch);
  assert.match(
    explicitBranch,
    /echo "CATALOG_VERSION=\$\{CATALOG_INPUT\}" >> \$GITHUB_ENV/,
  );
  assert.match(explicitBranch, /echo "VERSION_WAS_SET=true" >> \$GITHUB_ENV/);
  assert.doesNotMatch(explicitBranch, /CATALOG_VERSION=\$\{next\}|VERSION_WAS_SET=false/);

  assert.ok(checkTag);
  assert.doesNotMatch(
    checkTag,
    /CATALOG_VERSION:\s+\$\{\{\s*inputs\.catalog_version\s*\}\}/,
  );
});

test("omitted catalog input preserves the resolved auto catalog version", () => {
  const workflow = fs.readFileSync(".github/workflows/release.yml", "utf8");
  const resolveInput = workflow.match(
    /- name: Resolve inputs[\s\S]*?(?=\n      - name:)/,
  )?.[0];

  assert.ok(resolveInput);
  assert.match(resolveInput, /if \[ -n "\$CATALOG_INPUT" \]; then[\s\S]*?\n\s*else\n/);
  const autoBranch = resolveInput.match(
    /\n\s*else\n([\s\S]*?)\n\s*fi\n\s*if \[ -n "\$AGENTS_INPUT" \]/,
  )?.[1];
  assert.ok(autoBranch);
  assert.doesNotMatch(autoBranch, /\$CATALOG_INPUT/);
  assert.match(
    autoBranch,
    /const next = `\$\{match\[1\]\}\.\$\{match\[2\]\}\.\$\{Number\(match\[3\]\)\s*\+\s*1\}`;/,
  );
  assert.match(
    autoBranch,
    /fs\.appendFileSync\(process\.env\.GITHUB_ENV, `CATALOG_VERSION=\$\{next\}\\nVERSION_WAS_SET=false\\n`\)/,
  );
});

test("release workflow heredoc delimiter is valid and paired", () => {
  const workflow = fs.readFileSync(".github/workflows/release.yml", "utf8");
  const opener = workflow.match(
    /^[ \t]*[A-Za-z_][A-Za-z0-9_-]*\s+-\s*<<'([A-Za-z_][A-Za-z0-9_]*)'\s*$/m,
  );

  assert.ok(opener);
  const delimiter = opener[1];
  const escapedDelimiter = delimiter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const openingIndex = opener.index;
  const closingMatches = [...workflow.matchAll(
    new RegExp(`^[ \\t]*${escapedDelimiter}[ \\t]*$`, "gm"),
  )];

  assert.equal(closingMatches.length, 1);
  assert.ok(closingMatches[0].index > openingIndex);
});
