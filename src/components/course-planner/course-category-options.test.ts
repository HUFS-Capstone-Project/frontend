import { expect, it } from "vitest";

import { toggleCourseTag } from "./course-category-options";

it("코스의 전체 태그와 개별 태그를 번갈아 선택한다", () => {
  expect(toggleCourseTag(["FOOD"], "ALL", true)).toEqual(["ALL"]);
  expect(toggleCourseTag(["ALL"], "CAFE", true)).toEqual(["CAFE"]);
  expect(toggleCourseTag(["ALL"], "ALL", true)).toEqual([]);
  expect(toggleCourseTag(["a", "b"], "a", false)).toEqual(["b"]);
});
