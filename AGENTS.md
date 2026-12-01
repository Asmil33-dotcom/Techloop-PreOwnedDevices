# TechLoop Agent Instructions

Use `DEVELOPMENT_STANDARDS.md` as the project reference, but read only the
sections relevant to the requested change:

- Always apply Frontend, Backend, and Code Quality rules as applicable.
- Read Security Standards only for authentication, authorization, customer or
  admin data, payments, OTPs, uploads, API changes, or production settings.
- Read the relevant Before Handoff checks before finishing an implementation.

Run validation that matches the files changed. Do not run unrelated full-project
builds or test suites unless the user asks, the change affects those areas, or a
targeted check is unavailable. Report checks that were not run and why.

Keep changes focused. Preserve existing behavior unless the request explicitly
changes it. Ask before a destructive action or a broad refactor.
