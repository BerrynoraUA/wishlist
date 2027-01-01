import { BottomSheet, BottomSheetHeader, type BottomSheetRef } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { hapticImpact } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { useGT } from "gt-react-native";
import * as React from "react";
import { ActivityIndicator, ScrollView, useWindowDimensions, View } from "react-native";

export type ActionBottomSheetMessagePayload = {
  title: string;
  message?: string;
};

type ActionBottomSheetConfirmTone = "default" | "success" | "destructive";

export function ActionBottomSheetMessage({
  message,
  onClose,
}: {
  message: ActionBottomSheetMessagePayload | null;
  onClose: () => void;
}) {
  const t = useGT();
  const sheetRef = React.useRef<BottomSheetRef>(null);

  if (!message) return null;

  function handleClose() {
    void sheetRef.current?.dismiss();
  }

  return (
    <BottomSheet
      ref={sheetRef}
      detents={["auto"]}
      onDidDismiss={onClose}
      header={<BottomSheetHeader title={message.title} />}
    >
      <View className="gap-4 px-5">
        {message.message ? (
          <Text className="text-sm leading-5 text-text-muted">{message.message}</Text>
        ) : null}
        <Button onPress={handleClose}>
          <Text>{t("OK")}</Text>
        </Button>
      </View>
    </BottomSheet>
  );
}

type ActionBottomSheetConfirmProps = {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  isPending?: boolean;
  tone?: ActionBottomSheetConfirmTone;
  children?: React.ReactNode;
  confirmDisabled?: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

export function ActionBottomSheetConfirm(props: ActionBottomSheetConfirmProps) {
  // Callers close by flipping `open` (often right in `onConfirm`). Unmounting a presented
  // TrueSheet leaves its snapshot on screen on iOS, so stay mounted and dismiss it first.
  const [mounted, setMounted] = React.useState(props.open);
  if (props.open && !mounted) setMounted(true);

  const handleUnmounted = React.useCallback(() => setMounted(false), []);

  if (!mounted) return null;

  return <ActionBottomSheetConfirmContent {...props} onUnmounted={handleUnmounted} />;
}

function ActionBottomSheetConfirmContent({
  open,
  title,
  message,
  confirmLabel,
  isPending,
  tone = "default",
  children,
  confirmDisabled,
  onClose,
  onConfirm,
  onUnmounted,
}: ActionBottomSheetConfirmProps & { onUnmounted: () => void }) {
  const t = useGT();
  const sheetRef = React.useRef<BottomSheetRef>(null);
  const { height: windowHeight } = useWindowDimensions();

  React.useEffect(() => {
    if (open) return;
    let cancelled = false;
    const sheet = sheetRef.current;
    if (!sheet) {
      onUnmounted();
      return;
    }
    void sheet.dismiss().finally(() => {
      if (!cancelled) onUnmounted();
    });
    return () => {
      cancelled = true;
    };
  }, [open, onUnmounted]);

  function handleClose() {
    void sheetRef.current?.dismiss();
  }
  function handleDidDismiss() {
    onUnmounted();
    if (open) onClose();
  }
  function handleConfirm() {
    hapticImpact();
    onConfirm();
  }

  return (
    <BottomSheet ref={sheetRef} detents={["auto"]} onDidDismiss={handleDidDismiss}>
      <View className="gap-3 px-5 pt-5">
        <ScrollView style={{ maxHeight: windowHeight * 0.6, flexGrow: 0 }}>
          <View className="gap-4">
            <Text role="heading" className="text-center text-lg font-extrabold leading-6 text-text">
              {title}
            </Text>
            {message ? <Text className="text-sm leading-5 text-text-muted">{message}</Text> : null}
            {children}
          </View>
        </ScrollView>
        <View className="flex-row gap-2">
          <Button className="flex-1" variant="outline" disabled={isPending} onPress={handleClose}>
            <Text>{t("Cancel")}</Text>
          </Button>
          <Button
            variant={
              tone === "destructive" ? "destructive" : tone === "default" ? "default" : "tinted"
            }
            disabled={isPending || confirmDisabled}
            onPress={handleConfirm}
            className={cn(
              "flex-1",
              tone === "success" ? "rounded-lg border border-success/35 bg-success-bg" : undefined,
            )}
          >
            {isPending ? (
              <ActivityIndicator
                colorClassName={
                  tone === "success"
                    ? "accent-success"
                    : tone === "destructive"
                      ? "accent-white"
                      : "accent-primary-foreground"
                }
              />
            ) : null}
            <Text className={tone === "success" ? "text-success" : undefined}>{confirmLabel}</Text>
          </Button>
        </View>
      </View>
    </BottomSheet>
  );
}
