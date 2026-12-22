# ADR-0014: Graph view: force layout, hover tracing, map toolbar

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** graph-view

## Context

The map used one fixed layered layout (ELK, left to right). Users asked for a richer graph view and for something like Neo4j Browser: free-floating nodes they can drag and expand.

## Decision

- Keep ELK for the two layered layouts (left to right, top to bottom) and add a third, "Graph", laid out with d3-force (`forceLayout` in GraphParts.tsx). Nodes are round bubbles coloured by kind and ringed by repository colour. Edges are straight floating lines with relationship labels.
- Double-click in Graph layout loads the node's neighbours at depth 1 and merges them into the view. Positions already placed are kept so the graph doesn't reshuffle.
- Hover highlights a node's direct links; hover changes are delayed 60/140 ms to avoid flashing when crossing gaps.
- A map toolbar adds filters (all links / needs a check, kinds), depth 1–4 and the layout choice. The layout is saved in localStorage and can be set with `?layout=`.

## Alternatives Considered

| Alternative                                | Why not                                                                                         |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Cytoscape.js or Sigma for the graph layout | A second rendering stack beside React Flow; selection, panels and minimap would need rebuilding |
| Running ELK's force algorithm              | Slower in the browser and less natural spacing than d3-force                                    |

## Consequences

- New dependency: d3-force (small, no transitive deps).
- Expansions live in client state only; they reset when the focus changes.
- Drag and double-click are not covered by automated tests; they need a browser.
