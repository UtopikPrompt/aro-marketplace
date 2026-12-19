import fs from "node:fs";
import { pathToFileURL } from "node:url";

export const marketplacePath = ".github/plugin/marketplace.json";
const semverPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

const expectedPlugins = new Map([
  ["aro-agents", "UtopikPrompt/aro-agents-for-copilot"],
  ["aro-skills", "UtopikPrompt/aro-skills-for-copilot"],
  ["aro-agent-monitor", "UtopikPrompt/aro-canvas-for-copilot"],
]);

const pluginNamePattern = /^(?!.*(?:--|\.\.))[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/;
const githubRepoPattern = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function validateMarketplace(marketplace) {
  const failures = [];

  if (!marketplace || typeof marketplace !== "object" || Array.isArray(marketplace)) {
    return ["Marketplace must be a JSON object."];
  }
  if (typeof marketplace.name !== "string" || marketplace.name.trim() === "") {
    failures.push("Marketplace name is required.");
  }
  if (typeof marketplace.metadata?.description !== "string" || marketplace.metadata.description.trim() === "") {
    failures.push("Marketplace metadata.description is required.");
  }
  if (typeof marketplace.owner?.name !== "string" || marketplace.owner.name.trim() === "") {
    failures.push("Marketplace owner.name is required.");
  }
  if (!semverPattern.test(marketplace.metadata?.version ?? "")) {
    failures.push("Marketplace metadata.version must be exact SemVer.");
  }
  if (!Array.isArray(marketplace.plugins) || marketplace.plugins.length === 0) {
    failures.push("Marketplace plugins must be a non-empty array.");
    return failures;
  }

  const seenNames = new Set();
  const seenRepositories = new Set();

  for (const [index, plugin] of marketplace.plugins.entries()) {
    const label = `Plugin entry ${index}`;
    if (!plugin || typeof plugin !== "object" || Array.isArray(plugin)) {
      failures.push(`${label} must be an object.`);
      continue;
    }
    if (!pluginNamePattern.test(plugin.name ?? "")) {
      failures.push(`${label} has an invalid name.`);
    }
    if (!semverPattern.test(plugin.version ?? "")) {
      failures.push(`${label} has an invalid SemVer version.`);
    }
    if (seenNames.has(plugin.name)) {
      failures.push(`Duplicate plugin name: ${plugin.name}.`);
    }
    seenNames.add(plugin.name);

    const repository = plugin.source?.repo;
    if (plugin.source?.source !== "github" || !githubRepoPattern.test(repository ?? "")) {
      failures.push(`${label} must use a GitHub repository source.`);
    }
    if (seenRepositories.has(repository)) {
      failures.push(`Duplicate plugin repository: ${repository}.`);
    }
    seenRepositories.add(repository);

    if (expectedPlugins.has(plugin.name) && expectedPlugins.get(plugin.name) !== repository) {
      failures.push(`${plugin.name} must reference ${expectedPlugins.get(plugin.name)}.`);
    }
  }

  for (const [name, repository] of expectedPlugins) {
    const plugin = marketplace.plugins.find((entry) => entry?.name === name);
    if (!plugin) {
      failures.push(`Marketplace is missing ${name}.`);
    } else if (plugin.source?.repo !== repository) {
      failures.push(`${name} does not reference ${repository}.`);
    }
  }

  const unexpectedPlugins = marketplace.plugins
    .map((plugin) => plugin?.name)
    .filter((name) => name && !expectedPlugins.has(name));
  if (unexpectedPlugins.length > 0) {
    failures.push(`Unexpected native plugin entries: ${unexpectedPlugins.join(", ")}.`);
  }

  if (
    marketplace.plugins.some(
      (plugin) =>
        plugin?.name === "aro-mgmt" ||
        plugin?.source?.repo === "UtopikPrompt/aro-mgmt-for-copilot",
    )
  ) {
    failures.push("aro-mgmt-for-copilot is a VS Code extension, not a native plugin.");
  }

  return failures;
}

export function validateMarketplaceFile(filePath = marketplacePath) {
  let marketplace;
  try {
    marketplace = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return [`Unable to read ${filePath}: ${error.message}`];
  }
  return validateMarketplace(marketplace);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const failures = validateMarketplaceFile();
  if (failures.length > 0) {
    for (const failure of failures) console.error(failure);
    process.exitCode = 1;
  } else {
    console.log("Validated Aro Marketplace catalog.");
  }
}
