# 1. Record architecture decisions

Date: 2026-12-22
Status: Accepted

## Context

LinkMap will make several decisions that are hard to reverse: storage engine, parser, plugin API. Contributors need to know why those choices were made.

## Decision

Each such decision gets a short record in `docs/adr/`, numbered in order, with Context, Decision and Consequences sections.

## Consequences

Changing a recorded decision means writing a new ADR that supersedes the old one.
