# ADR-017 — three.js r160 stays vendored, its deprecation notice is filtered

Status: accepted (2026-12-16).

The stand must open from the file system with no network and no build step. The
pinned UMD build of three.js r160 is the last one that supports that contract in
this codebase; migrating to ES modules would require a bundler or module-aware
server and would break the single-file delivery. The vendor file is therefore
kept unchanged.

The UMD build prints one expected deprecation warning. `assets/vendor/three-warning-filter.js`
is loaded immediately before it and suppresses only the message containing
`deprecated with r150+`; every other console warning still reaches the user and
the e2e console gate. Revisit this decision when the stand moves to a bundler.
