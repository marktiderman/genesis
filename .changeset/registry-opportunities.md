---
"@marktiderman/genesis-cli": minor
---

`genesis registry opportunities [--json] [--report] [--all]`: reads the built registry and proposes merges where the same shape has two names (tables with near-equal columns, components with near-equal props, declarations with the same fields, duplicated value lists, synonym or near-duplicate names), each with a stable id, evidence, a confidence and a plain-words proposal. `resolveOpportunities` and the reporter port (`defineOpportunityReporter`, built-in `stdout` and `json`, `registry.reporter` in genesis.config.json) are exported from `@marktiderman/genesis-cli/registry/opportunities`.
