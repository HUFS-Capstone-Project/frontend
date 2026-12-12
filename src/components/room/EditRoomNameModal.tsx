import type { ClipboardEvent, FormEvent, KeyboardEvent } from "react";
import { memo, useCallback, useState } from "react";

import { CharacterLimitFeedback } from "@/components/common/CharacterLimitFeedback";
import { useControlledMaxLengthWarning } from "@/features/onboarding";
import { useOverlayFlowController, useRoomActionModalPresence } from "@/features/room/hooks";
import { lengthAfterInsertAtSelection } from "@/lib/string-max-length";
import { cn } from "@/lib/utils";
import type { RoomListRow } from "@/shared/types/room";

import { RoomModalShell } from "./RoomModalShell";

const ROOM_NAME_MAX_LENGTH = 20;
const ROOM_NAME_LIMIT_HINT = `최대 ${ROOM_NAME_MAX_LENGTH}자 이내로 입력해 주세요`;
const ROOM_NAME_REQUIRED_MESSAGE = "방 이름을 입력해 주세요";
const ROOM_NAME_MAX_LENGTH_MESSAGE = "방 이름은 최대 20자까지 입력할 수 있어요";

export type EditRoomNameModalSubmitResult = {
  success: boolean;
  fieldError?: string;
};

export type EditRoomNameModalProps = {
  room: RoomListRow | null;
  onClose: () => void;
  onSubmitRoomName: (
    room: RoomListRow,
    nextRoomName: string,
  ) => Promise<EditRoomNameModalSubmitResult>;
  isSubmitting?: boolean;
};

const EditRoomNameModalInner = memo(function EditRoomNameModalInner({
  displayRoom,
  visible,
  onClose,
  onSubmitRoomName,
  isSubmitting = false,
}: {
  displayRoom: RoomListRow;
  visible: boolean;
  onClose: () => void;
  onSubmitRoomName: (
    room: RoomListRow,
    nextRoomName: string,
  ) => Promise<EditRoomNameModalSubmitResult>;
  isSubmitting?: boolean;
}) {
  const [roomNameInput, setRoomNameInput] = useState(displayRoom.displayName);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const {
    limitWarning: roomNameLimitWarning,
    notifyLimitAttempt: notifyRoomNameLimitAttempt,
    applyChange: applyRoomNameChange,
    handleCompositionStart: handleRoomNameCompositionStart,
    handleCompositionEnd: handleRoomNameCompositionEnd,
  } = useControlledMaxLengthWarning(ROOM_NAME_MAX_LENGTH, roomNameInput);

  const handleSubmit = useCallback(async () => {
    if (isSubmitting) {
      return;
    }

    const trimmedName = roomNameInput.trim();
    if (trimmedName.length === 0) {
      setErrorMessage(ROOM_NAME_REQUIRED_MESSAGE);
      return;
    }

    if (trimmedName.length > ROOM_NAME_MAX_LENGTH) {
      setErrorMessage(ROOM_NAME_MAX_LENGTH_MESSAGE);
      return;
    }

    const result = await onSubmitRoomName(displayRoom, roomNameInput);
    if (result.success) {
      return;
    }

    if (result.fieldError) {
      setErrorMessage(result.fieldError);
    }
  }, [displayRoom, isSubmitting, onSubmitRoomName, roomNameInput]);

  const handleChangeRoomName = useCallback(
    (next: string) => {
      applyRoomNameChange(next, setRoomNameInput);
    },
    [applyRoomNameChange],
  );

  const handleRoomNameKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void handleSubmit();
        return;
      }

      if ((event.nativeEvent as globalThis.KeyboardEvent).isComposing) {
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (event.key.length !== 1) {
        return;
      }

      const input = event.currentTarget;
      const nextLength = lengthAfterInsertAtSelection(
        roomNameInput,
        input.selectionStart,
        input.selectionEnd,
        1,
      );
      if (nextLength > ROOM_NAME_MAX_LENGTH) {
        notifyRoomNameLimitAttempt();
      }
    },
    [handleSubmit, notifyRoomNameLimitAttempt, roomNameInput],
  );

  const handleRoomNamePaste = useCallback(
    (event: ClipboardEvent<HTMLInputElement>) => {
      const pastedText = event.clipboardData.getData("text");
      if (!pastedText) {
        return;
      }

      const input = event.currentTarget;
      const nextLength = lengthAfterInsertAtSelection(
        roomNameInput,
        input.selectionStart,
        input.selectionEnd,
        pastedText.length,
      );
      if (nextLength > ROOM_NAME_MAX_LENGTH) {
        notifyRoomNameLimitAttempt();
      }
    },
    [notifyRoomNameLimitAttempt, roomNameInput],
  );

  const handleRoomNameBeforeInput = useCallback(
    (event: FormEvent<HTMLInputElement>) => {
      const nativeEvent = event.nativeEvent as InputEvent;
      if (nativeEvent.isComposing) {
        return;
      }

      const text = nativeEvent.data;
      if (!text) {
        return;
      }

      const input = event.currentTarget;
      const nextLength = lengthAfterInsertAtSelection(
        roomNameInput,
        input.selectionStart,
        input.selectionEnd,
        text.length,
      );
      if (nextLength > ROOM_NAME_MAX_LENGTH) {
        notifyRoomNameLimitAttempt();
      }
    },
    [notifyRoomNameLimitAttempt, roomNameInput],
  );

  return (
    <RoomModalShell
      label="방 이름 변경"
      visible={visible}
      onOverlayClick={onClose}
      className="z-60"
    >
      <div className="px-6 pt-8 pb-5">
        <h2 className="text-foreground text-center text-base leading-snug font-bold">
          방 이름 변경
        </h2>
        <p className="text-foreground mt-3 text-center text-sm leading-relaxed">
          새로운 방 이름을 입력해 주세요
        </p>

        <div className="mt-4">
          <label htmlFor="edit-room-name" className="sr-only">
            방 이름
          </label>
          <input
            id="edit-room-name"
            value={roomNameInput}
            maxLength={ROOM_NAME_MAX_LENGTH}
            autoComplete="off"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="none"
            aria-describedby={
              errorMessage || roomNameLimitWarning ? "edit-room-name-feedback" : undefined
            }
            className={cn(
              "border-input placeholder:text-muted-foreground bg-background h-11 w-full rounded-xl border px-4 text-sm outline-none",
              "ring-0 focus:ring-0 focus-visible:ring-0",
              errorMessage ? "border-destructive" : undefined,
            )}
            placeholder="방 이름을 입력해 주세요"
            onChange={(event) => {
              handleChangeRoomName(event.target.value);
              setErrorMessage(null);
            }}
            onCompositionStart={handleRoomNameCompositionStart}
            onCompositionEnd={handleRoomNameCompositionEnd}
            onBeforeInput={handleRoomNameBeforeInput}
            onKeyDown={handleRoomNameKeyDown}
            onPaste={handleRoomNamePaste}
          />
          <CharacterLimitFeedback
            warningId="edit-room-name-feedback"
            currentLength={roomNameInput.length}
            maxLength={ROOM_NAME_MAX_LENGTH}
            warning={errorMessage ?? (roomNameLimitWarning ? ROOM_NAME_LIMIT_HINT : null)}
          />
        </div>
      </div>
      <div className="border-border/50 flex border-t">
        <button
          type="button"
          className={cn(
            "flex-1 py-4 text-sm font-medium ring-0 transition-colors outline-none focus-visible:ring-0",
            "border-border/50 text-muted-foreground hover:bg-muted/25 active:bg-muted/35 border-r",
            isSubmitting ? "cursor-not-allowed opacity-60" : undefined,
          )}
          onClick={onClose}
          disabled={isSubmitting}
        >
          취소
        </button>
        <button
          type="button"
          className={cn(
            "text-foreground hover:bg-muted/25 active:bg-muted/35 flex-1 py-4 text-sm font-medium ring-0 transition-colors outline-none focus-visible:ring-0",
            isSubmitting ? "cursor-not-allowed opacity-80" : undefined,
          )}
          onClick={() => {
            void handleSubmit();
          }}
          disabled={isSubmitting}
        >
          {isSubmitting ? "저장 중..." : "저장"}
        </button>
      </div>
    </RoomModalShell>
  );
});

/**
 * 방 이름 변경 모달. RoomActionModal과 동일한 presence/history 패턴으로 동작한다.
 */
export function EditRoomNameModal({
  room,
  onClose,
  onSubmitRoomName,
  isSubmitting,
}: EditRoomNameModalProps) {
  const { displayRoom, visible } = useRoomActionModalPresence(room);
  const { requestClose } = useOverlayFlowController({
    open: room != null,
    onClose,
    historyStateKey: "editRoomNameModal",
  });

  if (!displayRoom) {
    return null;
  }

  return (
    <EditRoomNameModalInner
      key={displayRoom.id}
      displayRoom={displayRoom}
      visible={visible}
      onClose={requestClose}
      onSubmitRoomName={onSubmitRoomName}
      isSubmitting={isSubmitting}
    />
  );
}
