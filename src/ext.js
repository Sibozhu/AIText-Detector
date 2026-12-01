// The extension API object to use. Firefox exposes it as `browser` and returns promises from
// every method; Chrome only has `chrome`, and since Manifest V3 its methods return promises too.
// Picking whichever exists keeps one copy of the code for both builds: `chrome` on Chrome,
// `browser` on Firefox, promises either way.
export const ext = globalThis.browser ?? globalThis.chrome;
