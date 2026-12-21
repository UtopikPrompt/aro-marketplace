# P7 distribution evidence

P7 records the distribution compatibility boundary without changing the
marketplace catalog.

The static fixture at
[`test/fixtures/p7DistributionCompatibility.fixture.json`](../test/fixtures/p7DistributionCompatibility.fixture.json)
mirrors the three native plugin entries currently discoverable through the
marketplace:

- `aro-agents`
- `aro-skills`
- `aro-agent-monitor`

It also records `aro-mgmt` and `aro-evolution` as rejected extension
candidates. Their repositories provide VS Code extensions rather than native
Agent Plugins, so neither ID is eligible for marketplace membership.

Marketplace discovery only makes those native entries visible to a client.
Discovery does not mean install, authentication, promotion, or activation.
Those actions remain separate client or extension concerns.

For P7, the catalog, versions, and workflows remain unchanged. The fixture and
tests are evidence only and do not publish, register, install, or enable any
artifact.
