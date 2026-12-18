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
  rejectLowerVersion,
  setCatalogVersion,
} from "../scripts/sync-marketplace.mjs";

const marketplace = JSON.parse(fs.readFileSync(marketplacePath, "utf8"));
const packageManifest = JSON.parse(fs.readFileSync("package.json", "utf8"));
const packageLock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));

test("catalog contains the two separate native Aro plugins", () => {
  assert.equal(validateMarketplaceFile().length, 0);
  assert.deepEqual(
    marketplace.plugins.map(({ name, source }) => [name, source.repo]),
    [
      ["aro-agents", "UtopikPrompt/aro-agents-for-copilot"],
      ["aro-skills", "UtopikPrompt/aro-skills-for-copilot"],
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

test("catalog plugin versions use exact SemVer", () => {
  const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
  assert.match(marketplace.metadata.version, semver);
  for (const plugin of marketplace.plugins) assert.match(plugin.version, semver);
});

test("tooling package versions are consistent", () => {
  assert.equal(packageLock.version, packageManifest.version);
  assert.equal(packageLock.packages[""].version, packageManifest.version);
});

test("catalog and plugin versions reject downgrades", () => {
  assert.equal(compareSemver("1.2.3", "1.2.2"), 1);
  const correction = structuredClone(marketplace);
  assert.throws(
    () => setCatalogVersion(correction, "0.0.8"),
    /catalog downgrade rejected: 0\.0\.11 -> 0\.0\.8/,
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

test("README documents the extension compatibility boundary", () => {
  const readme = fs.readFileSync("README.md", "utf8");
  assert.match(readme, /Aro Management repository is intentionally \*\*not\*\*/);
  assert.match(readme, /separately as an extension/);
});

test("release workflow is manually triggered and creates an exact release", () => {
  const workflow = fs.readFileSync(".github/workflows/release.yml", "utf8");
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /catalog_version:/);
  assert.match(workflow, /required:\s*false/);
  assert.match(workflow, /Number\(match\[3\]\)\s*\+\s*1/);
  assert.match(workflow, /Create GitHub Release/);
});
