# Report-only score-zone ownership summary

**Milestone:** Stage 5D.1-R  
**Status:** Implemented as a pure reporting helper. It is not a replacement for, or a completion claim for, the original positional 5D.1 proposal.

## Contract

`summariseScoreZoneOwnership(zoneOwners)` accepts a fixed collection of zone-owner IDs and returns the total number of zones, red-owned zones, blue-owned zones, neutral zones, and the red/blue shares.

Accepted values are:
- `TEAM_RED` (`0`);
- `TEAM_BLUE` (`1`);
- `-1` for neutral/unclaimed.

The function is deterministic, read-only and independent of WorldState. It validates its input and rejects unknown owner values rather than silently classifying them.

## Deliberate boundary

This helper does not define scoring zones, award ownership, inspect unit or company coordinates, read opponent observations, assign/rebalance units, create routes, or write to simulation state. It has no simulation-pipeline consumer. A future scoring layer may call it after that layer has established fixed zone ownership; the summary itself cannot change gameplay.

The original 5D.1 proposal—positional gap/encirclement detection and proactive sector widening—remains unimplemented and is not represented by this helper.
