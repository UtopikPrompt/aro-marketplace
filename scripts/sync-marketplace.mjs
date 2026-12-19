import fs from "node:fs";
import { pathToFileURL } from "node:url";

const marketplacePath = ".github/plugin/marketplace.json";
const semverPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function compareSemver(left, right) {
  if (!semverPattern.test(left) || !semverPattern.test(right)) {
    throw new Error(`Invalid SemVer comparison: ${left} or ${right}`);
  }
  const leftParts = left.split("+")[0].split("-");
  const rightParts = right.split("+")[0].split("-");
  const leftCore = leftParts[0].split(".").map(Number);
  const rightCore = rightParts[0].split(".").map(Number);
  for (let index = 0; index < 3; index += 1) {
    if (leftCore[index] !== rightCore[index]) return leftCore[index] - rightCore[index];
  }
  if (!leftParts[1] && !rightParts[1]) return 0;
  if (!leftParts[1]) return 1;
  if (!rightParts[1]) return -1;
  const leftPre = leftParts[1].split(".");
  const rightPre = rightParts[1].split(".");
  for (let index = 0; index < Math.max(leftPre.length, rightPre.length); index += 1) {
    if (leftPre[index] === undefined) return -1;
    if (rightPre[index] === undefined) return 1;
    if (leftPre[index] === rightPre[index]) continue;
    const leftNumeric = /^\d+$/.test(leftPre[index]);
    const rightNumeric = /^\d+$/.test(rightPre[index]);
    if (leftNumeric && rightNumeric) return Number(leftPre[index]) - Number(rightPre[index]);
    if (leftNumeric) return -1;
    if (rightNumeric) return 1;
    return leftPre[index] < rightPre[index] ? -1 : 1;
  }
  return 0;
}

export function rejectLowerVersion(marketplace, label, currentVersion, nextVersion) {
  if (compareSemver(nextVersion, currentVersion) < 0) {
    throw new Error(`${label} downgrade rejected: ${currentVersion} -> ${nextVersion}`);
  }
}

export function setCatalogVersion(marketplace, catalogVersion) {
  if (!semverPattern.test(catalogVersion)) {
    throw new Error(`catalog_version is not exact SemVer: ${catalogVersion}`);
  }
  rejectLowerVersion(
    marketplace,
    "catalog",
    marketplace.metadata.version,
    catalogVersion,
  );
  marketplace.metadata.version = catalogVersion;
  return marketplace;
}

function readArg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

export async function fetchPluginVersion(name, repository, explicitVersion) {
  let expectedTag;
  if (explicitVersion) {
    if (!semverPattern.test(explicitVersion)) throw new Error(`${name} version is not exact SemVer: ${explicitVersion}`);
    expectedTag = `v${explicitVersion}`;
  }

  const releasePath = expectedTag
    ? `releases/tags/${encodeURIComponent(expectedTag)}`
    : "releases/latest";
  const url = `https://api.github.com/repos/UtopikPrompt/${repository}/${releasePath}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Unable to fetch ${url}: ${response.status}`);
  const release = await response.json();
  const tag = release.tag_name ?? "";
  if (expectedTag && tag !== expectedTag) {
    throw new Error(`${name} release tag mismatch: expected ${expectedTag}, received ${tag}`);
  }
  if (!expectedTag && (!/^v/.test(tag) || !semverPattern.test(tag.slice(1)))) {
    throw new Error(`${name} latest release has an invalid tag: ${tag}`);
  }
  return tag.slice(1);
}

async function updatePackageVersions(catalogVersion) {
  const packagePath = "package.json";
  const lockPath = "package-lock.json";

  if (!fs.existsSync(packagePath)) {
    console.log("Skipping package.json update: file not found.");
    return;
  }

  const pkg = JSON.parse(fs.readFileSync(packagePath, "utf8"));
  if (pkg.version !== catalogVersion) {
    rejectLowerVersion(
      { metadata: { version: pkg.version } },
      "package.json",
      pkg.version,
      catalogVersion,
    );
    pkg.version = catalogVersion;
    fs.writeFileSync(packagePath, `${JSON.stringify(pkg, null, 2)}\n`);
    console.log(`Updated package.json version to ${catalogVersion}.`);
  }

  if (fs.existsSync(lockPath)) {
    const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
    if (lock.packages[""].version !== catalogVersion) {
      rejectLowerVersion(
        { metadata: { version: lock.packages[""].version } },
        "package-lock.json",
        lock.packages[""].version,
        catalogVersion,
      );
      lock.packages[""].version = catalogVersion;
      lock.version = catalogVersion;
      fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
      console.log(`Updated package-lock.json version to ${catalogVersion}.`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const catalogVersion = process.env.CATALOG_VERSION || readArg("catalog-version");
  const agentsVersion = await fetchPluginVersion(
    "aro-agents",
    "aro-agents-for-copilot",
    process.env.AGENTS_VERSION || readArg("agents-version"),
  );
  const skillsVersion = await fetchPluginVersion(
    "aro-skills",
    "aro-skills-for-copilot",
    process.env.SKILLS_VERSION || readArg("skills-version"),
  );
  const canvasVersion = await fetchPluginVersion(
    "aro-agent-monitor",
    "aro-canvas-for-copilot",
    process.env.CANVAS_VERSION || readArg("canvas-version"),
  );

  const marketplace = JSON.parse(fs.readFileSync(marketplacePath, "utf8"));

  if (catalogVersion) {
    setCatalogVersion(marketplace, catalogVersion);
  } else {
    const derivedCatalogVersion = compareSemver(marketplace.metadata.version, agentsVersion) >= 0
      ? marketplace.metadata.version
      : agentsVersion;
    const derivedSkillsCatalogVersion = compareSemver(derivedCatalogVersion, skillsVersion) >= 0
      ? derivedCatalogVersion
      : skillsVersion;
    marketplace.metadata.version = compareSemver(derivedSkillsCatalogVersion, canvasVersion) >= 0
      ? derivedSkillsCatalogVersion
      : canvasVersion;
  }

  for (const [name, version] of [
    ["aro-agents", agentsVersion],
    ["aro-skills", skillsVersion],
    ["aro-agent-monitor", canvasVersion],
  ]) {
    const plugin = marketplace.plugins.find((entry) => entry.name === name);
    if (!plugin) throw new Error(`Marketplace is missing ${name}.`);
    rejectLowerVersion(marketplace, `${name} plugin`, plugin.version, version);
    plugin.version = version;
  }

  fs.writeFileSync(marketplacePath, `${JSON.stringify(marketplace, null, 2)}\n`);
  console.log(`Synced marketplace: aro-agents ${agentsVersion}; aro-skills ${skillsVersion}; aro-agent-monitor ${canvasVersion}; catalog ${marketplace.metadata.version}.`);

  await updatePackageVersions(marketplace.metadata.version);
}
