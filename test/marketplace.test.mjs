import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  marketplacePath,
  validateMarketplace,
  validateMarketplaceFile,
} from "../scripts/validate.mjs";

const marketplace = JSON.parse(fs.readFileSync(marketplacePath, "utf8"));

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

test("README documents the extension compatibility boundary", () => {
  const readme = fs.readFileSync("README.md", "utf8");
  assert.match(readme, /Aro Management repository is intentionally \*\*not\*\*/);
  assert.match(readme, /separately as an extension/);
});
