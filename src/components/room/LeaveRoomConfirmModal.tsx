import { memo, useCallback } from "react";

import { useOverlayFlowController, useRoomActionModalPresence } from "@/features/room/hooks";
import { cn } from "@/lib/utils";
import type { RoomListRow } from "@/shared/types/room";

import { RoomModalShell } from "./RoomModalShell";

const LEAVE_WARNING = "방을 나가면 저장한 장소를 볼 수 없게 돼요. \n 그래도 나가시겠어요?";

export type LeaveRoomConfirmModalProps = {
  room: RoomListRow | null;
  onClose: () => void;
  /** 확인 시 호출. 이후 API 연동 시 여기서 `leaveRoom(room.id)` 등 처리 */
  onConfirmLeave: (room: RoomListRow) => void;
  isSubmitting?: boolean;
};

const LeaveRoomConfirmModalInner = memo(function LeaveRoomConfirmModalInner({
  displayRoom,
  visible,
  onClose,
  onConfirmLeave,
  isSubmitting = false,
}: {
  displayRoom: RoomListRow;
  visible: boolean;
  onClose: () => void;
  onConfirmLeave: (room: RoomListRow) => void;
  isSubmitting?: boolean;
}) {
  const handleConfirm = useCallback(() => {
    if (isSubmitting) {
      return;
    }

    onConfirmLeave(displayRoom);
  }, [displayRoom, isSubmitting, onConfirmLeave]);

  return (
    <RoomModalShell label="방 나가기" visible={visible} onOverlayClick={onClose} className="z-60">
      <div className="px-6 pt-8 pb-5 text-center">
        <h2 className="text-foreground text-base leading-snug font-bold">방 나가기</h2>
        <p className="text-foreground mt-3 text-sm leading-relaxed whitespace-pre-line">
          {LEAVE_WARNING}
        </p>
      </div>

      <div className="border-border/50 flex border-t">
        <button
          type="button"
          className={cn(
            "flex-1 py-4 text-sm font-medium transition-colors",
            "border-border/50 text-muted-foreground hover:bg-muted/25 active:bg-muted/35 border-r",
          )}
          onClick={onClose}
          disabled={isSubmitting}
        >
          취소
        </button>
        <button
          type="button"
          className="text-brand-coral hover:bg-muted/25 active:bg-muted/35 flex-1 py-4 text-sm font-medium transition-colors"
          onClick={handleConfirm}
          disabled={isSubmitting}
        >
          {isSubmitting ? "나가는 중..." : "나가기"}
        </button>
      </div>
    </RoomModalShell>
  );
});

/**
 * 방 나가기 확인. RoomModalShell·presence 훅 패턴은 InviteCodeModal과 동일.
 */
export function LeaveRoomConfirmModal({
  room,
  onClose,
  onConfirmLeave,
  isSubmitting,
}: LeaveRoomConfirmModalProps) {
  const { displayRoom, visible } = useRoomActionModalPresence(room);
  const { requestClose } = useOverlayFlowController({
    open: room != null,
    onClose,
    historyStateKey: "leaveRoomConfirmModal",
  });

  if (!displayRoom) return null;

  return (
    <LeaveRoomConfirmModalInner
      displayRoom={displayRoom}
      visible={visible}
      onClose={requestClose}
      onConfirmLeave={onConfirmLeave}
      isSubmitting={isSubmitting}
    />
  );
}
