import {
  ActionBottomSheetMessage,
  type ActionBottomSheetMessagePayload,
} from "@/components/ui/action-bottom-sheet";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { Textarea } from "@/components/ui/textarea";
import { SettingsControlsLabeledInput } from "@/components/settings/settings-controls";
import { SettingsSection } from "@/components/settings/settings-section";
import { type useProfile, useUpdateProfile } from "@/hooks/use-settings";
import { parseProfileNumber } from "@/lib/profile-number";
import { useGT } from "gt-react-native";
import { UserRound } from "lucide-react-native";
import * as React from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { View } from "react-native";

type PersonalDetailsFormValues = {
  height: string;
  shoeSize: string;
  bio: string;
};

/** The photo, name and nickname are edited from the header instead, in `ProfileEditSheet`. */
export function PersonalDetailsSettings({
  profile: { height, shoe_size: shoeSize, bio },
}: {
  profile: NonNullable<ReturnType<typeof useProfile>["data"]>;
}) {
  const t = useGT();
  const updateProfile = useUpdateProfile();
  const [message, setMessage] = React.useState<ActionBottomSheetMessagePayload | null>(null);
  const { control, handleSubmit, reset } = useForm<PersonalDetailsFormValues>({
    defaultValues: toFormValues({ height, shoeSize, bio }),
  });
  const bioLength = useWatch({ control, name: "bio" }).length;

  // Keyed on these fields alone, so saving a new name or photo keeps unsaved edits here.
  React.useEffect(() => {
    reset(toFormValues({ height, shoeSize, bio }));
  }, [height, shoeSize, bio, reset]);

  function submitForm(values: PersonalDetailsFormValues) {
    updateProfile.mutate(
      {
        height: parseProfileNumber(values.height),
        shoe_size: parseProfileNumber(values.shoeSize),
        bio: values.bio.trim() || null,
      },
      {
        onSuccess: () => setMessage({ title: t("Saved"), message: t("Profile updated.") }),
        onError: (error) =>
          setMessage({ title: t("Profile update failed"), message: error.message }),
      },
    );
  }

  return (
    <>
      <SettingsSection
        id="personal-details"
        title={t("Personal details")}
        icon={UserRound}
        defaultOpen
      >
        <View className="flex-row gap-3">
          <Controller
            control={control}
            name="height"
            render={({ field: { onChange, value } }) => (
              <SettingsControlsLabeledInput
                className="flex-1"
                label={t("Height")}
                value={value}
                onChangeText={onChange}
                keyboardType="decimal-pad"
                placeholder="175"
                hint={t("cm")}
              />
            )}
          />
          <Controller
            control={control}
            name="shoeSize"
            render={({ field: { onChange, value } }) => (
              <SettingsControlsLabeledInput
                className="flex-1"
                label={t("Shoe size")}
                value={value}
                onChangeText={onChange}
                keyboardType="decimal-pad"
                placeholder="42"
                hint={t("EU")}
              />
            )}
          />
        </View>
        <Text className="text-xs text-text-muted">
          {t("Friends see your height and shoe size on your profile.")}
        </Text>
        <View className="gap-2">
          <View className="flex-row items-center justify-between gap-2">
            <Text className="text-sm font-semibold text-text">{t("Bio")}</Text>
            <Text className="text-xs text-text-muted">{bioLength}/160</Text>
          </View>
          <Controller
            control={control}
            name="bio"
            render={({ field: { onChange, value } }) => (
              <Textarea
                accessibilityLabel={t("Bio")}
                value={value}
                onChangeText={onChange}
                maxLength={160}
                numberOfLines={4}
                placeholder={t("Tell your friends a little about yourself...")}
                className="h-28 text-text"
              />
            )}
          />
        </View>
        <Button disabled={updateProfile.isPending} onPress={handleSubmit(submitForm)}>
          <Text>{updateProfile.isPending ? t("Saving...") : t("Save Changes")}</Text>
        </Button>
      </SettingsSection>
      <ActionBottomSheetMessage message={message} onClose={() => setMessage(null)} />
    </>
  );
}

function toFormValues({
  height,
  shoeSize,
  bio,
}: {
  height: number | null;
  shoeSize: number | null;
  bio: string | null;
}): PersonalDetailsFormValues {
  return {
    height: height?.toString() ?? "",
    shoeSize: shoeSize?.toString() ?? "",
    bio: bio ?? "",
  };
}
