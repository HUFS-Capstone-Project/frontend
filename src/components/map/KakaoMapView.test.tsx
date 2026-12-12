// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { KakaoMapView } from "./KakaoMapView";

const mocks = vi.hoisted(() => ({
  setPosition: vi.fn(),
  setMap: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
  created: vi.fn(),
}));
vi.mock("@/shared/lib/kakao-map-sdk", () => ({
  loadKakaoMapSdk: async () => ({
    maps: {
      LatLng: class {},
      Map: class {
        getLevel = () => 3;
        setDraggable = vi.fn();
        setLevel = vi.fn();
        setCenter = vi.fn();
        panTo = vi.fn();
        relayout = vi.fn();
      },
      CustomOverlay: class {
        constructor(options: { content: HTMLElement }) {
          mocks.created(options.content);
        }
        setMap = mocks.setMap;
        setPosition = mocks.setPosition;
        setZIndex = vi.fn();
      },
      event: { addListener: mocks.addListener, removeListener: mocks.removeListener },
    },
  }),
}));

it("동일한 마커를 재사용하고 바뀐 위치와 콜백을 반영한 뒤 정리한다", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.createElement("div"));
  const place = {
    id: "1",
    name: "장소",
    latitude: 37,
    longitude: 127,
    address: "",
    category: "CAFE",
  };
  const moved = { ...place, latitude: 37.5 };
  const select = vi.fn();
  try {
    const render = (item: typeof place, click: () => void) =>
      act(async () => {
        root.render(
          <KakaoMapView appKey="mock" places={[item]} center={place} onPlaceMarkerClick={click} />,
        );
      });
    await render(place, vi.fn());
    await render({ ...place }, vi.fn());
    expect(mocks.setPosition).not.toHaveBeenCalled();
    await render(moved, select);
    expect(mocks.created).toHaveBeenCalledOnce();
    expect(mocks.setPosition).toHaveBeenCalledOnce();
    mocks.created.mock.calls[0][0].click();
    expect(select).toHaveBeenCalledWith(moved);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
  expect(mocks.setMap).toHaveBeenCalledWith(null);
  expect(mocks.removeListener.mock.calls).toEqual(mocks.addListener.mock.calls);
});
