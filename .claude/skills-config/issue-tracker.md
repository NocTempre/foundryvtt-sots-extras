# Issue tracker: markdown in the project's shared folder

Specs and tickets are markdown files under `/mnt/project-files/tickets/`, the folder every project thread shares. They are never GitHub issues and never files in this repo: both are public, and a ticket may quote the owner or a book.

- One feature per directory, `tickets/<feature-slug>/`: the spec is `spec.md`, each ticket is `issues/<NN>-<slug>.md`, numbered from `01`.
- Near the top of a ticket: `Status:` (a string from [triage-labels.md](triage-labels.md), then `claimed` or `resolved`) and `Blocked by: NN, NN`. It is unblocked when every ticket it lists is `resolved`.
- Comments go at the end under `## Comments`.
- Other threads write here too: read a file again just before changing it.
- **Publish to the issue tracker**: create the file. **Fetch the ticket**: read the path or number given. **Close**: `Status: resolved`, with the pull request's link.
- No access to that folder: say so and stop, don't fall back to GitHub issues.

Pull requests stay on GitHub. **PRs as a request surface: no.**

## Wayfinding operations

- **Map**: `tickets/<effort>/map.md`. **Child ticket**: `issues/NN-<slug>.md` beside it, the question in its body, with `Type:` (`research`, `prototype`, `grilling` or `task`).
- **Frontier**: the open, unblocked, unclaimed tickets; the lowest number first. **Claim**: save `Status: claimed` before any work.
- **Resolve**: the answer under `## Answer`, `Status: resolved`, and a line with a link under `## Decisions so far` in `map.md`.
