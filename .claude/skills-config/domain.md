# Domain docs

One context for the whole repo: `GLOSSARY.md` at the root and decisions in `docs/adr/`. Neither exists until `domain-modeling` has a term or a decision to write; if one is missing, carry on without a word.

- Before exploring, read the glossary and the decisions that touch the area, then [TABLES.md](../../docs/TABLES.md) for where values are kept.
- Name things as the glossary does. A concept it lacks is either the wrong word or a gap to note for `domain-modeling`.
- Work that goes against a decision says so and says why; it never overrides one in silence.
- Both files ship in a public repo: [IP.md](../../docs/IP.md) decides which names and words they may hold, and `docs/adr/` counts toward the docs budget.
- A rule a machine can check becomes a test in `tests/conventions/`, not a decision record.
