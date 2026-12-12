import { Check, ChevronDown, Route, User } from "lucide-react";
import { lazy, Suspense, useCallback, useMemo, useRef, useState } from "react";

import { type BottomNavId, BottomNavigationBar } from "@/components/common/BottomNavigationBar";
import { BottomNavToast } from "@/components/common/BottomNavToast";
import { LIST_TOP_BAR_AFTER_TITLE_CLASS, ListTopBar } from "@/components/common/ListTopBar";
import { MapBackdropLayer } from "@/components/common/MapBackdropLayer";
import {
  COURSE_ROUTE_COLLAPSED_SHEET_CONTENT_CLASS,
  COURSE_ROUTE_COLLAPSED_SHEET_PANEL_CLASS,
  COURSE_ROUTE_FIT_BOUNDS_PADDING,
} from "@/components/course-planner/course-map-constants";
import {
  type CourseEditDraftSnapshot,
  CoursePlaceInfoPanel,
} from "@/components/course-planner/CoursePlaceInfoPanel";
import { CoursePlannerBottomSheet } from "@/components/course-planner/CoursePlannerBottomSheet";
import { DateCalendarPanel } from "@/components/course-planner/DateTimeSelectionPanel";
import {
  MAP_CHIP_BASE_CLASS,
  MAP_CHIP_SELECTED_CLASS,
  MAP_CHIP_UNSELECTED_CLASS,
  MAP_FILTER_PANEL_BASE_CLASS,
} from "@/components/map/chip-style";
import { weightedMapCenter } from "@/components/mypage/map-places-from-my-saved";
import { savedCourseToPlannerStops } from "@/components/mypage/saved-course-planner-map";
import { SavedCourseCard } from "@/components/mypage/SavedCourseCard";
import { useSavedCourseMapData } from "@/components/mypage/use-saved-course-map-data";
import { PlaceDetailSheet } from "@/components/place/PlaceDetailSheet";
import { BrandMarkerLoader } from "@/components/ui/BrandMarkerLoader";
import { COURSE_TOAST_DURATION_MS } from "@/features/course-planner/constants";
import { useDateCourseDetailQuery } from "@/features/course-planner/hooks/use-date-course-detail-query";
import { useRoomDateCoursesQuery } from "@/features/course-planner/hooks/use-room-date-courses-query";
import { useUpdateDateCourseMutation } from "@/features/course-planner/hooks/use-update-date-course-mutation";
import {
  createMapRouteViewportKey,
  getCourseStopRouteMapData,
  mapPlacesOrderSignature,
} from "@/features/course-planner/lib/course-stop-map-data";
import { isDateCourseConflictError } from "@/features/course-planner/lib/date-course-errors";
import { mapRoomSavedDateCourseToSavedCourse } from "@/features/course-planner/lib/map-room-saved-date-course";
import type { BottomNavToastPlacement } from "@/hooks/use-bottom-nav-controller";
import { useInfiniteScrollTrigger } from "@/hooks/use-infinite-scroll-trigger";
import { usePointerDownOutside } from "@/hooks/use-pointer-down-outside";
import { cn } from "@/lib/utils";
import { resolveGeneralApiErrorMessage } from "@/shared/api/error";
import { MAP_INITIAL_CENTER } from "@/shared/config/map";
import { COMMON_TEXT, COURSE_TEXT } from "@/shared/config/text";
import type { CourseSavePayload, SavedCourse } from "@/shared/types/course";
import type { SavedPlace } from "@/shared/types/my-page";
import { usePlaceDetailStore } from "@/store/place-detail-store";

import { useRoomSavedCourseFilters } from "./use-room-saved-course-filters";

const KAKAO_MAP_APP_KEY = import.meta.env.VITE_KAKAO_MAP_APP_KEY;
const KakaoMapView = lazy(() =>
  import("@/components/map/KakaoMapView").then((module) => ({ default: module.KakaoMapView })),
);

type PlaceListSavedCoursesPageProps = {
  roomId?: string | null;
  roomName?: string;
  savedPlaces: SavedPlace[];
  toastMessage: string;
  toastPlacement?: BottomNavToastPlacement;
  onShowToast?: (message: string, durationMs?: number) => void;
  onSelectBottomNav: (id: BottomNavId) => void;
  onBackToMap: () => void;
  onSwitchTab: (tab: "places" | "courses") => void;
};

function formatCount(count: number) {
  return count > 999 ? "999+" : String(count);
}

function filterChipClass(active: boolean) {
  return cn(MAP_CHIP_BASE_CLASS, active ? MAP_CHIP_SELECTED_CLASS : MAP_CHIP_UNSELECTED_CLASS);
}

function formatDateLabel(date: string | null) {
  return date ?? "날짜";
}

export function PlaceListSavedCoursesPage({
  roomId = null,
  roomName,
  savedPlaces,
  toastMessage,
  toastPlacement = "bottom",
  onShowToast,
  onSelectBottomNav,
  onBackToMap,
  onSwitchTab,
}: PlaceListSavedCoursesPageProps) {
  const updateDateCourseMutation = useUpdateDateCourseMutation();
  const [selectedCourse, setSelectedCourse] = useState<SavedCourse | null>(null);
  const [courseOverrides, setCourseOverrides] = useState<Record<string, SavedCourse>>({});
  const [isCourseSheetExpanded, setIsCourseSheetExpanded] = useState(false);
  const [courseEditDraft, setCourseEditDraft] = useState<CourseEditDraftSnapshot | null>(null);
  const roomDateCoursesQuery = useRoomDateCoursesQuery({
    roomId,
    enabled: Boolean(roomId),
  });
  const dateCourseDetailQuery = useDateCourseDetailQuery({
    roomId,
    dateCourseId: selectedCourse?.id ?? null,
    enabled: Boolean(selectedCourse),
  });

  const detailOpen = usePlaceDetailStore((s) => s.isOpen);
  const selectedPlaceId = usePlaceDetailStore((s) => s.selectedPlaceId);
  const closeDetail = usePlaceDetailStore((s) => s.closeDetail);
  const overlayMapOpen = Boolean(selectedCourse) || detailOpen;
  const filterChromeRef = useRef<HTMLDivElement>(null);
  const courseListScrollRef = useRef<HTMLDivElement>(null);
  const loadMoreCoursesRef = useInfiniteScrollTrigger({
    enabled:
      !overlayMapOpen &&
      roomDateCoursesQuery.hasNextPage &&
      !roomDateCoursesQuery.isFetching &&
      !roomDateCoursesQuery.isFetchingNextPage,
    rootRef: courseListScrollRef,
    onLoadMore: () => {
      void roomDateCoursesQuery.fetchNextPage();
    },
  });

  const apiCourses = useMemo(
    () =>
      (roomDateCoursesQuery.data?.pages ?? []).flatMap((page) =>
        page.items.map((course) => mapRoomSavedDateCourseToSavedCourse(course, roomId)),
      ),
    [roomDateCoursesQuery.data?.pages, roomId],
  );

  const savedCourses = useMemo(
    () => apiCourses.map((course) => courseOverrides[course.id] ?? course),
    [apiCourses, courseOverrides],
  );

  const {
    openPopup,
    selectedMemberIds,
    selectedDate,
    memberOptions,
    memberChipApplied,
    dateChipApplied,
    allChipActive,
    visibleCourses,
    closeFilterPopups,
    handleSelectAll,
    handleToggleMember,
    handlePickCalendarDate,
    toggleMemberFilterPopup,
    toggleDateFilterPopup,
  } = useRoomSavedCourseFilters(savedCourses);

  usePointerDownOutside(filterChromeRef, openPopup !== null && !overlayMapOpen, closeFilterPopups);

  const selectedCourseWithDetail = useMemo(() => {
    if (!selectedCourse) {
      return null;
    }

    const detailCourse = dateCourseDetailQuery.data
      ? mapRoomSavedDateCourseToSavedCourse(dateCourseDetailQuery.data, roomId)
      : selectedCourse;

    return courseOverrides[detailCourse.id] ?? detailCourse;
  }, [courseOverrides, dateCourseDetailQuery.data, roomId, selectedCourse]);

  const firstRoomDateCoursePage = roomDateCoursesQuery.data?.pages[0] ?? null;
  const totalCourseCount = firstRoomDateCoursePage
    ? firstRoomDateCoursePage.totalCount
    : savedCourses.length;
  const isInitialCoursesLoading =
    roomDateCoursesQuery.isLoading && roomDateCoursesQuery.data == null;
  const emptyTitle =
    savedCourses.length === 0
      ? "아직 저장한 데이트 코스가 없어요"
      : "조건에 맞는 데이트 코스가 없어요";
  const emptyDescription =
    savedCourses.length === 0
      ? "코스를 만들면 이곳에 차곡차곡 모아둘게요"
      : "필터를 바꾸면 저장해둔 다른 코스를 볼 수 있어요";

  const draftRouteMapData = useMemo(
    () => (courseEditDraft ? getCourseStopRouteMapData(courseEditDraft.stops) : null),
    [courseEditDraft],
  );

  const { mapPins, selectedCourseRouteMapData, mapCenter } = useSavedCourseMapData({
    courses: visibleCourses,
    selectedCourse: courseEditDraft ? null : selectedCourseWithDetail,
    savedPlaces,
    detailOpen,
    selectedPlaceId,
  });

  const resolvedMapPins = draftRouteMapData?.places ?? mapPins;
  const resolvedRouteMapData = draftRouteMapData ?? selectedCourseRouteMapData;
  const resolvedMapCenter = useMemo(
    () => (resolvedMapPins.length > 0 ? weightedMapCenter(resolvedMapPins) : mapCenter),
    [mapCenter, resolvedMapPins],
  );

  const mapRouteViewportKey = useMemo(
    () =>
      createMapRouteViewportKey({
        courseId: selectedCourseWithDetail?.id,
        courseEditDraft,
        fallbackOrderKey: mapPlacesOrderSignature(resolvedMapPins),
        isSheetExpanded: isCourseSheetExpanded,
      }),
    [courseEditDraft, isCourseSheetExpanded, resolvedMapPins, selectedCourseWithDetail?.id],
  );

  const handleSelectCourse = (course: SavedCourse) => {
    setIsCourseSheetExpanded(false);
    setCourseEditDraft(null);
    setSelectedCourse(course);
  };

  const handleShowRoute = () => {
    setIsCourseSheetExpanded(false);
  };

  const handlePersistCourse = async (prevCourseId: string, payload: CourseSavePayload) => {
    if (payload.kind !== "edit") {
      return;
    }

    const source = savedCourses.find((course) => course.id === prevCourseId) ?? selectedCourse;
    if (!source || !roomId) {
      onShowToast?.(COURSE_TEXT.toast.roomInfoNotFound, COURSE_TOAST_DURATION_MS);
      throw new Error("roomId is required to update date course");
    }

    const roomPlaceIds = payload.stops.map((stop) => stop.roomPlaceId);
    if (roomPlaceIds.length === 0) {
      onShowToast?.(COURSE_TEXT.toast.placeMinRequired, COURSE_TOAST_DURATION_MS);
      throw new Error("roomPlaceIds is required to update date course");
    }

    try {
      const updatedDetail = await updateDateCourseMutation.mutateAsync({
        roomId,
        dateCourseId: prevCourseId,
        courseName: payload.title,
        roomPlaceIds,
      });

      const updatedCourse = mapRoomSavedDateCourseToSavedCourse(updatedDetail, roomId);
      const nextCourse: SavedCourse = {
        ...source,
        ...updatedCourse,
        savedFromRoomName: source.savedFromRoomName,
      };

      setCourseOverrides((current) => ({ ...current, [prevCourseId]: nextCourse }));
      setSelectedCourse(nextCourse);
      onShowToast?.(COURSE_TEXT.toast.updated, COURSE_TOAST_DURATION_MS);
    } catch (error) {
      if (isDateCourseConflictError(error)) {
        throw error;
      }
      onShowToast?.(
        resolveGeneralApiErrorMessage(error, { fallback: COMMON_TEXT.defaultApiError }),
        COURSE_TOAST_DURATION_MS,
      );
      throw error;
    }
  };

  return (
    <div className="room-no-caret -m-page relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {overlayMapOpen ? (
        <MapBackdropLayer>
          <Suspense fallback={<div className="bg-muted h-full w-full" aria-hidden />}>
            <KakaoMapView
              appKey={KAKAO_MAP_APP_KEY}
              places={resolvedMapPins}
              center={resolvedMapPins.length > 0 ? resolvedMapCenter : MAP_INITIAL_CENTER}
              fitBoundsCoordinates={
                selectedCourseWithDetail ? resolvedRouteMapData.routeCoordinates : []
              }
              fitBoundsPadding={
                selectedCourseWithDetail ? COURSE_ROUTE_FIT_BOUNDS_PADDING : undefined
              }
              routeCoordinates={
                selectedCourseWithDetail ? resolvedRouteMapData.routeCoordinates : []
              }
              markerLabelByPlaceId={
                selectedCourseWithDetail ? resolvedRouteMapData.markerLabelByPlaceId : {}
              }
              viewportKey={
                selectedCourseWithDetail
                  ? `room-course-route-${mapRouteViewportKey}`
                  : "room-courses"
              }
              className="h-full w-full"
            />
          </Suspense>
        </MapBackdropLayer>
      ) : null}

      <ListTopBar
        title={roomName}
        trailing={
          selectedCourseWithDetail
            ? `${resolvedRouteMapData.places.length}개 장소`
            : `${formatCount(totalCourseCount)}개`
        }
        variant={overlayMapOpen ? "overlay" : "sticky"}
        backLabel={
          detailOpen ? "장소 상세 닫기" : selectedCourse ? "코스 상세 닫기" : "지도로 이동"
        }
        onBack={() => {
          if (detailOpen) {
            closeDetail();
            return;
          }
          if (selectedCourse) {
            setCourseEditDraft(null);
            setSelectedCourse(null);
            return;
          }
          onBackToMap();
        }}
      >
        {!overlayMapOpen ? (
          <div className={cn(LIST_TOP_BAR_AFTER_TITLE_CLASS, "space-y-3")}>
            <div className="grid grid-cols-2 border-b border-[#ececec]">
              <button
                type="button"
                onClick={() => onSwitchTab("places")}
                className="border-r border-[#ececec] pb-2 text-center text-sm font-medium text-[#b3b3b3]"
              >
                장소 목록
              </button>
              <button
                type="button"
                className="border-b-2 border-[#f38c86] pb-2 text-center text-sm font-semibold text-[#f38c86]"
              >
                저장된 데이트 코스
              </button>
            </div>

            <div
              ref={filterChromeRef}
              className="relative flex flex-wrap items-center gap-2 overflow-visible"
            >
              <button
                type="button"
                onClick={handleSelectAll}
                className={cn(filterChipClass(allChipActive), "shrink-0 px-3")}
                aria-pressed={allChipActive}
              >
                전체
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={toggleMemberFilterPopup}
                  className={cn(filterChipClass(memberChipApplied), "shrink-0 gap-1 px-3")}
                  aria-expanded={openPopup === "member"}
                  aria-haspopup="listbox"
                  aria-pressed={memberChipApplied}
                >
                  멤버
                  <ChevronDown
                    className={cn(
                      "size-3.5 shrink-0 opacity-80 transition-transform duration-150",
                      openPopup === "member" && "-rotate-180",
                      memberChipApplied ? "text-primary-foreground/90" : "text-muted-foreground",
                    )}
                    aria-hidden
                  />
                </button>

                {openPopup === "member" ? (
                  <div
                    role="listbox"
                    aria-label="멤버 필터"
                    className={cn(
                      MAP_FILTER_PANEL_BASE_CLASS,
                      "absolute left-0 z-40 mt-1! flex max-h-[min(18.5rem,calc(100vh-12rem))] w-[min(16.5rem,calc(100vw-4rem))] min-w-36 flex-col rounded-lg! backdrop-saturate-150",
                    )}
                  >
                    {roomDateCoursesQuery.isLoading ? (
                      <div className="divide-border/35 divide-y px-1.5 py-0.5">
                        {Array.from({ length: 3 }, (_, index) => (
                          <div
                            key={`member-skel-${index}`}
                            className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2 py-2"
                          >
                            <div className="bg-muted/70 size-9 shrink-0 animate-pulse rounded-full" />
                            <div className="bg-muted/60 h-3 w-[55%] animate-pulse rounded-sm" />
                            <div className="bg-muted/50 size-4.5 shrink-0 animate-pulse rounded-full" />
                          </div>
                        ))}
                      </div>
                    ) : memberOptions.length === 0 ? (
                      <div className="px-4 py-5 text-center">
                        <p className="text-foreground text-xs font-semibold">
                          아직 저장한 멤버가 없어요
                        </p>
                        <p className="text-muted-foreground mt-1 text-[0.68rem] leading-relaxed font-medium">
                          코스가 저장되면 멤버별로 볼 수 있어요
                        </p>
                      </div>
                    ) : (
                      <ul
                        className="scrollbar-hide flex min-h-0 w-full flex-1 flex-col overflow-y-auto pb-px"
                        role="presentation"
                      >
                        {memberOptions.map((member) => {
                          const checked = selectedMemberIds.includes(member.id);
                          return (
                            <li
                              key={member.id}
                              className="group hover:bg-muted/35 focus-within:bg-muted/30 active:bg-muted/45 flex w-full min-w-0 transition-colors"
                            >
                              <label className="grid w-full min-w-0 cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 px-3 py-2.5 transition-colors focus-visible:outline-none">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => handleToggleMember(member.id)}
                                  className="sr-only"
                                  aria-checked={checked}
                                />
                                <MemberAvatar
                                  imageUrl={member.profileImageUrl}
                                  className="size-9"
                                />
                                <span className="text-foreground min-w-0 truncate text-xs leading-tight font-semibold">
                                  {member.nickname}
                                </span>
                                <span
                                  className={cn(
                                    "flex size-4.5 shrink-0 items-center justify-center rounded-full border transition-colors duration-150",
                                    checked
                                      ? "border-primary bg-primary text-primary-foreground"
                                      : "border-muted-foreground/35 bg-background group-hover:border-muted-foreground/55",
                                  )}
                                  aria-hidden
                                >
                                  <Check
                                    className={cn(
                                      "size-2.5 shrink-0",
                                      checked ? "opacity-100" : "opacity-0",
                                    )}
                                    strokeWidth={3}
                                  />
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                ) : null}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={toggleDateFilterPopup}
                  className={cn(
                    filterChipClass(dateChipApplied),
                    "max-w-[min(11rem,calc(100vw-8rem))] shrink-0 gap-1 truncate px-3",
                  )}
                  aria-expanded={openPopup === "date"}
                  aria-haspopup="dialog"
                  aria-pressed={dateChipApplied}
                >
                  <span className="min-w-0 truncate">{formatDateLabel(selectedDate)}</span>
                  <ChevronDown
                    className={cn(
                      "size-3.5 shrink-0 opacity-80 transition-transform duration-150",
                      openPopup === "date" && "-rotate-180",
                      dateChipApplied && "text-primary-foreground/90",
                      !dateChipApplied && "text-muted-foreground",
                    )}
                    aria-hidden
                  />
                </button>

                {openPopup === "date" ? (
                  <div className="absolute top-full left-0 z-40 mt-1 w-[min(20rem,calc(100vw-2rem))]">
                    <DateCalendarPanel
                      className="rounded-lg border-0 shadow-[0_6px_20px_rgb(0_0_0/0.08)]"
                      selectedDate={selectedDate}
                      onSelectDate={handlePickCalendarDate}
                    />
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </ListTopBar>

      {selectedCourseWithDetail ? (
        <div className="pointer-events-none absolute top-[max(5rem,calc(var(--inset-top)+4.5rem))] left-[max(1rem,var(--inset-left))] z-40 flex items-center">
          <button
            type="button"
            onClick={handleShowRoute}
            className={cn(
              MAP_CHIP_BASE_CLASS,
              MAP_CHIP_UNSELECTED_CLASS,
              "hover:bg-muted/70 active:bg-muted pointer-events-auto h-9 px-3 font-semibold transition-colors",
            )}
          >
            <Route className="size-3.5" aria-hidden />
            경로 보기
          </button>
        </div>
      ) : null}

      {!overlayMapOpen ? (
        <div
          ref={courseListScrollRef}
          className="scrollbar-hide relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pt-3 pb-[max(1rem,calc(var(--inset-bottom)+5.75rem))]"
        >
          {isInitialCoursesLoading ? (
            <SavedCourseListSkeleton />
          ) : visibleCourses.length > 0 ? (
            <div className="space-y-2 pb-2">
              {visibleCourses.map((course) => (
                <SavedCourseCard key={course.id} course={course} onSelect={handleSelectCourse} />
              ))}
              <div ref={loadMoreCoursesRef} className="h-1" aria-hidden />
              {roomDateCoursesQuery.isFetchingNextPage ? (
                <div className="flex justify-center px-5 py-6">
                  <BrandMarkerLoader />
                </div>
              ) : null}
            </div>
          ) : roomDateCoursesQuery.isError ? (
            <SavedCourseListState
              title="데이트 코스를 불러오지 못했어요"
              description="잠시 뒤에 다시 확인해 주세요"
            />
          ) : (
            <SavedCourseListState title={emptyTitle} description={emptyDescription} />
          )}
        </div>
      ) : null}

      <CoursePlannerBottomSheet
        label="저장한 코스 상세"
        modal={false}
        open={Boolean(selectedCourse)}
        onClose={() => {
          setCourseEditDraft(null);
          setSelectedCourse(null);
        }}
        className="pointer-events-none"
        overlayClassName="pointer-events-none bg-transparent"
        panelClassName={cn(
          "pointer-events-auto",
          !isCourseSheetExpanded && COURSE_ROUTE_COLLAPSED_SHEET_PANEL_CLASS,
        )}
        contentClassName={
          !isCourseSheetExpanded ? COURSE_ROUTE_COLLAPSED_SHEET_CONTENT_CLASS : undefined
        }
        onHandleClick={() => setIsCourseSheetExpanded((current) => !current)}
        onDragDismiss={() => setIsCourseSheetExpanded(false)}
      >
        {selectedCourseWithDetail ? (
          <CoursePlaceInfoPanel
            courseTitle={selectedCourseWithDetail.title}
            roomId={roomId}
            stops={savedCourseToPlannerStops(selectedCourseWithDetail, savedPlaces)}
            onBack={() => setSelectedCourse(null)}
            onSave={(payload) => handlePersistCourse(selectedCourseWithDetail.id, payload)}
            hideNewCourseSaveButton
            collapsed={!isCourseSheetExpanded}
            onExpand={() => setIsCourseSheetExpanded(true)}
            onDraftChange={setCourseEditDraft}
          />
        ) : null}
      </CoursePlannerBottomSheet>

      {!selectedCourse ? (
        <div className="android-keyboard-lift pointer-events-none absolute inset-x-0 bottom-0 z-30 *:pointer-events-auto">
          <BottomNavToast message={toastMessage} placement={toastPlacement} />
          <BottomNavigationBar activeId="map" onSelect={onSelectBottomNav} />
        </div>
      ) : null}

      <PlaceDetailSheet roomId={roomId} savedPlaces={savedPlaces} />
    </div>
  );
}

function SavedCourseListSkeleton() {
  return (
    <div className="space-y-2 pb-2" aria-label="저장된 데이트 코스를 불러오는 중">
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={`room-saved-course-skeleton-${index}`}
          className="bg-card flex items-center gap-3 rounded-lg px-2.5 py-2.5"
        >
          <div className="bg-muted/65 size-9 shrink-0 animate-pulse rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="bg-muted/65 h-3.5 w-[48%] animate-pulse rounded-md" />
            <div className="bg-muted/45 h-3 w-[72%] animate-pulse rounded-md" />
          </div>
          <div className="bg-muted/45 size-4 shrink-0 animate-pulse rounded-full" />
        </div>
      ))}
    </div>
  );
}

function SavedCourseListState({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex min-h-48 flex-col items-center justify-center px-5 py-10 text-center">
      <p className="text-foreground text-sm font-semibold">{title}</p>
      <p className="text-muted-foreground mt-1.5 max-w-64 text-xs leading-relaxed font-medium">
        {description}
      </p>
    </div>
  );
}

function MemberAvatar({ imageUrl, className }: { imageUrl?: string | null; className?: string }) {
  const url = imageUrl?.trim() ?? "";
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(url) && failedUrl !== url;

  const handleImageError = useCallback(() => {
    setFailedUrl(url);
  }, [url]);

  if (showImage) {
    return (
      <img
        src={url}
        alt=""
        className={cn("shrink-0 rounded-full object-cover", className)}
        referrerPolicy="no-referrer"
        onError={handleImageError}
      />
    );
  }

  return (
    <span
      className={cn(
        "bg-muted text-muted-foreground flex shrink-0 items-center justify-center rounded-full",
        className,
      )}
      aria-hidden
    >
      <User className="size-4.5" strokeWidth={2} />
    </span>
  );
}
