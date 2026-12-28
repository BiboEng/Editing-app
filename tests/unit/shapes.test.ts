import { expect, test } from "vitest";
import { mmss, plural } from "@/lib/shapes";

test("lengths never lose a minute when they round up", () => {
  expect([0, 9.4, 59.4, 59.6, 60, 119.7, 125].map(mmss)).toEqual([
    "0:00",
    "0:09",
    "0:59",
    "1:00",
    "1:00",
    "2:00",
    "2:05",
  ]);
});
test("one is not many", () => expect([plural(1, "credit"), plural(2, "credit")]).toEqual(["1 credit", "2 credits"]));
