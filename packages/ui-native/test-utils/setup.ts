// Vitest setup. Cleans up @testing-library/react state between tests, and puts back what a test
// changed globally (its `vi.spyOn` spies, the `__DEV__` flag) even when its assertions fail first.
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (globalThis as { __DEV__?: boolean }).__DEV__;
});
