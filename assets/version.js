/* Single runtime version for every page and bundle.
 *
 * tools/set_version.py rewrites the two literals below.  Anything that reports
 * provenance (handoff envelopes, solver engine records, reports) reads this
 * object instead of carrying a version of its own, so a release bump cannot
 * leave a stale number in a delivered artifact. */
(function (root) {
  "use strict";
  var U = root.U3VE = root.U3VE || {};
  U.VERSION = { text: "32.3", full: "32.3.0" };
})(typeof window !== "undefined" ? window : globalThis);
