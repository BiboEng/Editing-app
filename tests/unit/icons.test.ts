import { expect, test } from "vitest";
import { findIcon } from "@/engine/icons";

test("finds icons however the AI writes them", () => {
  for (const n of ["animal:fox", "fruit:grape", "grapes", "icon:clock", "red apple", "logo:youtube"])
    expect(findIcon(n), n).not.toBeNull();
  expect(findIcon("animal:fox")!.logo).toBe(false);
  expect(findIcon("logo:youtube")!.logo).toBe(true);
  expect(findIcon("logo:not a real company")).toBeNull();
  // A path is only ever read as a word, so it cannot reach another file.
  expect(findIcon("../../../zzqx")).toBeNull();
});
