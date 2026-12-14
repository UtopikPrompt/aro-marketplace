# Aro Plugin Marketplace

An Agent Plugin marketplace for GitHub Copilot and VS Code. The catalog at
[`.github/plugin/marketplace.json`](.github/plugin/marketplace.json) lists
the separately installable native plugins in the Aro ecosystem.

## Catalog

- `aro-agents` — specialist worker agents from
  [aro-agents-for-copilot](https://github.com/UtopikPrompt/aro-agents-for-copilot).
- `aro-skills` — reusable workflow skills from
  [aro-skills-for-copilot](https://github.com/UtopikPrompt/aro-skills-for-copilot).

The Aro Management repository is intentionally **not** a marketplace plugin.
It is a VS Code extension, so Agent Plugin clients must not treat it as a
native plugin. Install or enable
[Aro Management for Copilot](https://github.com/UtopikPrompt/aro-mgmt-for-copilot)
separately as an extension when management features are needed.

## Add the marketplace

In VS Code, open the Agent Customizations editor, select **Browse**, configure
marketplaces, and add:

```text
UtopikPrompt/aro-plugin-marketplace
```

Alternatively, set the experimental marketplace source:

```json
{
  "chat.plugins.marketplaces": [
    "UtopikPrompt/aro-plugin-marketplace"
  ]
}
```

Adding the marketplace only makes its catalog available; install each desired
plugin separately.

## Validation

```shell
npm test
npm run lint
```

Validation checks the catalog structure, GitHub source entries, expected
plugin/manifest names, and the required separation from the Aro Management
VS Code extension.
