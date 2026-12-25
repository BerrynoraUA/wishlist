import { useIsOnline } from "@/hooks/use-is-online";
import { Button } from "@/components/ui/button";
import {
  ActionBottomSheetMessage,
  type ActionBottomSheetMessagePayload,
} from "@/components/ui/action-bottom-sheet";
import {
  BottomSheet,
  BottomSheetHeader,
  BottomSheetScrollView,
  type BottomSheetRef,
} from "@/components/ui/bottom-sheet";
import { StyledPressable } from "@/components/ui/styled-pressable";
import { Text } from "@/components/ui/text";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AvatarPickerSheet } from "@/components/settings/sheets/avatar-picker-sheet";
import { SettingsControlsLabeledInput } from "@/components/settings/settings-controls";
import { useCheckNickname, type useProfile, useUpdateProfile } from "@/hooks/use-settings";
import { hapticSuccess } from "@/lib/haptics";
import { useImageUploadField } from "@/lib/image-upload";
import { removeOwnedStorageImage } from "@/lib/storage";
import { isDefaultAvatarUrl } from "@wishlist/backend/lib/default-avatars";
import { isNameBlocked } from "@wishlist/backend/lib/blocked-names";
import * as ImagePicker from "expo-image-picker";
import * as React from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { type ScrollView, View } from "react-native";
import { useGT } from "gt-react-native";

const MAX_AVATAR_UPLOAD_BYTES = 5 * 1024 * 1024;

type ProfileFormValues = {
  displayName: string;
  nickname: string;
};

/** Mounted only while open, so every visit starts from the saved profile. */
export function ProfileEditSheet({
  profile,
  onClose,
}: {
  profile: NonNullable<ReturnType<typeof useProfile>["data"]>;
  onClose: () => void;
}) {
  const t = useGT();
  const sheetRef = React.useRef<BottomSheetRef>(null);
  const sheetScrollRef = React.useRef<ScrollView>(null);
  const savedRef = React.useRef(false);
  const updateProfile = useUpdateProfile();
  const avatarUpload = useImageUploadField("avatar");
  const isOnline = useIsOnline();
  const checkNickname = useCheckNickname();
  const { control, handleSubmit, setValue } = useForm<ProfileFormValues>({
    defaultValues: {
      displayName: profile.display_name ?? "",
      nickname: profile.nickname ?? "",
    },
  });
  const values = useWatch({ control }) as ProfileFormValues;
  const [message, setMessage] = React.useState<ActionBottomSheetMessagePayload | null>(null);
  const [isAvatarPickerOpen, setIsAvatarPickerOpen] = React.useState(false);
  // A default avatar chosen in the picker, applied on save like every other field.
  const [selectedDefaultAvatarUrl, setSelectedDefaultAvatarUrl] = React.useState<string | null>(
    null,
  );
  const [nicknameStatus, setNicknameStatus] = React.useState<
    "idle" | "checking" | "available" | "taken"
  >("idle");
  const latestNicknameRef = React.useRef("");

  React.useEffect(() => {
    const trimmedNickname = values.nickname.trim();
    latestNicknameRef.current = trimmedNickname;

    if (
      !isOnline ||
      !trimmedNickname ||
      trimmedNickname.length < 3 ||
      trimmedNickname === profile.nickname
    ) {
      setNicknameStatus("idle");
      return;
    }

    setNicknameStatus((current) => (current === "checking" ? current : "checking"));
    const timeout = setTimeout(() => {
      checkNickname.mutate(trimmedNickname, {
        onSuccess: (available) => {
          if (latestNicknameRef.current !== trimmedNickname) return;
          setNicknameStatus(available ? "available" : "taken");
        },
        onError: () => {
          if (latestNicknameRef.current !== trimmedNickname) return;
          setNicknameStatus("idle");
        },
      });
    }, 500);

    return () => clearTimeout(timeout);
  }, [isOnline, values.nickname, profile.nickname]);

  // Whatever was chosen this session wins over the stored one, so a fresh choice is
  // visible before it is saved.
  const avatarPreviewUri =
    avatarUpload.pickedImage?.uri ?? selectedDefaultAvatarUrl ?? profile.avatar_url ?? null;
  const trimmedDisplayName = values.displayName.trim();
  const trimmedNickname = values.nickname.trim();
  const displayNameError = React.useMemo(() => {
    if (trimmedDisplayName.length === 0) return t("Display name is required");
    if (trimmedDisplayName.length < 3) return t("Display name must be at least 3 characters");
    if (isNameBlocked(trimmedDisplayName)) return t("This name is not allowed");
    return null;
  }, [trimmedDisplayName, t]);

  const nicknameError = React.useMemo(() => {
    if (trimmedNickname.length === 0) return t("Nickname is required");
    if (trimmedNickname.length < 3) return t("Nickname must be at least 3 characters");
    if (isNameBlocked(trimmedNickname)) return t("This nickname is not allowed");
    if (nicknameStatus === "taken") return t("This nickname is already taken");
    return null;
  }, [trimmedNickname, nicknameStatus, t]);

  async function submitForm(formValues: ProfileFormValues) {
    if (displayNameError || nicknameError) return;

    const previousAvatarUrl = profile.avatar_url ?? null;
    let avatarUrl: string | null | undefined;

    if (avatarUpload.pickedImage) {
      // Waits on the background upload started when the image was picked; usually already
      // resolved. `undefined` means it failed and the error is on the field.
      avatarUrl = await avatarUpload.resolveImageUrl(previousAvatarUrl ?? "");

      if (avatarUrl === undefined) {
        setMessage({
          title: t("Image upload failed"),
          message: avatarUpload.error ?? t("Could not save image."),
        });
        return;
      }
    } else if (selectedDefaultAvatarUrl) {
      avatarUrl = selectedDefaultAvatarUrl;
    }

    updateProfile.mutate(
      {
        display_name: formValues.displayName.trim(),
        nickname: formValues.nickname.trim(),
        // Only sent when the user picked a new image, so saving other fields never
        // touches the existing avatar.
        ...(avatarUrl !== undefined && { avatar_url: avatarUrl }),
      },
      {
        onSuccess: () => {
          void avatarUpload.commitPendingUpload(previousAvatarUrl);
          // Swapping an uploaded photo for a default leaves the old file behind.
          if (
            selectedDefaultAvatarUrl &&
            avatarUrl === selectedDefaultAvatarUrl &&
            !isDefaultAvatarUrl(previousAvatarUrl)
          ) {
            void removeOwnedStorageImage("avatars", previousAvatarUrl);
          }
          savedRef.current = true;
          hapticSuccess();
          void sheetRef.current?.dismiss();
        },
        onError: (error) => {
          void avatarUpload.discardPendingUpload();

          if (isNicknameDuplicateError(error)) {
            setNicknameStatus("taken");
            return;
          }

          setMessage({ title: t("Profile update failed"), message: error.message });
        },
      },
    );
  }

  async function handlePickAvatar() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      setMessage({
        title: t("Permission required"),
        message: t("Allow photo library access to choose a profile image."),
      });
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      // Round crop overlay, matching how the avatar is rendered. Android only — iOS's
      // native crop UI is always a square and exposes no option for this. `aspect` still
      // has to be 1:1, otherwise the oval comes out as an ellipse.
      shape: "oval",
      aspect: [1, 1],
      quality: 0.85,
    });

    if (result.canceled) return;

    const asset = result.assets[0];

    if (!asset) return;

    if (asset.fileSize && asset.fileSize > MAX_AVATAR_UPLOAD_BYTES) {
      setMessage({
        title: t("Image too large"),
        message: t("Choose an image that is 5 MB or less."),
      });
      return;
    }

    // Shows immediately and uploads in the background. Nothing is written to the profile
    // until Save, so backing out of the screen leaves the current avatar untouched.
    setSelectedDefaultAvatarUrl(null);
    avatarUpload.onPick({
      uri: asset.uri,
      mimeType: asset.mimeType,
      fileName: asset.fileName,
    });
  }

  const isSaving = updateProfile.isPending || avatarUpload.isUploading;

  function handleDidDismiss() {
    // A photo uploads as soon as it is picked, so leaving without saving has to drop it.
    if (!savedRef.current) avatarUpload.onClear();
    onClose();
  }

  return (
    <>
      <BottomSheet
        ref={sheetRef}
        scrollableRef={sheetScrollRef}
        detents={["auto"]}
        dismissible={!isSaving}
        onDidDismiss={handleDidDismiss}
        header={<BottomSheetHeader title={t("Profile")} />}
        footer={
          <View className="w-full border-t border-border-subtle bg-bg-elevated px-5 pt-3">
            <Button disabled={isSaving} onPress={handleSubmit(submitForm)}>
              <Text>{isSaving ? t("Saving...") : t("Save Changes")}</Text>
            </Button>
          </View>
        }
      >
        <BottomSheetScrollView
          ref={sheetScrollRef}
          className="max-h-full"
          contentContainerClassName="gap-4 px-5 pb-3"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <StyledPressable
            accessibilityRole="button"
            accessibilityLabel={t("Change profile photo")}
            onPress={() => setIsAvatarPickerOpen(true)}
            className="flex-row items-center gap-3 active:opacity-80"
          >
            <Avatar
              alt={profile.display_name ?? profile.nickname ?? t("Your profile")}
              className="size-14"
            >
              {avatarPreviewUri ? <AvatarImage source={{ uri: avatarPreviewUri }} /> : null}
              <AvatarFallback
                className="bg-primary"
                initialsClassName="text-xl text-primary-foreground"
              />
            </Avatar>
            <Text className="flex-1 font-semibold text-brand">{t("Change profile photo")}</Text>
          </StyledPressable>

          <Controller
            control={control}
            name="displayName"
            render={({ field: { onChange, value } }) => (
              <SettingsControlsLabeledInput
                label={t("Display Name")}
                value={value}
                onChangeText={onChange}
                maxLength={50}
                placeholder={t("Your name")}
                error={displayNameError}
              />
            )}
          />
          <Controller
            control={control}
            name="nickname"
            render={({ field: { value } }) => (
              <SettingsControlsLabeledInput
                label={t("Nickname")}
                value={value}
                onChangeText={(nextValue) =>
                  setValue("nickname", nextValue.toLowerCase().replace(/[^a-z0-9._-]/g, ""))
                }
                maxLength={30}
                placeholder={t("your-nickname")}
                error={nicknameError}
                hint={
                  nicknameStatus === "checking"
                    ? t("Checking...")
                    : nicknameStatus === "available"
                      ? t("Available")
                      : undefined
                }
              />
            )}
          />
        </BottomSheetScrollView>
      </BottomSheet>
      <AvatarPickerSheet
        open={isAvatarPickerOpen}
        selectedUrl={avatarPreviewUri}
        onSelect={(url) => {
          avatarUpload.onClear();
          setSelectedDefaultAvatarUrl(url);
        }}
        onUpload={handlePickAvatar}
        onClose={() => setIsAvatarPickerOpen(false)}
      />
      <ActionBottomSheetMessage message={message} onClose={() => setMessage(null)} />
    </>
  );
}

function isNicknameDuplicateError(error: Error) {
  const code = "code" in error ? String(error.code) : "";
  const message = error.message.toLowerCase();

  return (
    code === "23505" &&
    (message.includes("profiles_nickname_unique") || message.includes("nickname"))
  );
}
