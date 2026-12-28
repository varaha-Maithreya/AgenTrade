---
name: Feature request
about: Suggest a new capability, benchmark, broker adapter, or improvement
title: "[feat] "
labels: enhancement
assignees: ""
---

## Problem or Motivation
What problem does this solve, or what research/trading workflow does it improve?

## Proposed Solution
Describe the change you'd like to see (endpoints, UI windows, risk checks, metrics, etc.).

## Safety & Verification Notes
- If this touches order execution or paper trading, how does it route through `apps/api/src/trading/risk-guard.ts`?
- What out-of-sample tests, anti-lookahead checks, or benchmarks would validate it?

## Alternatives Considered
Any alternative approaches you considered.
