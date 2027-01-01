import { useIsOnline } from "@/hooks/use-is-online";
import { useRef as useSheetScrollRef } from "react";
import type { ScrollView as SheetScrollViewType } from "react-native";
import { scrapeProductLink } from "@/api/scrape-product";
import {
  AutocompleteDropdown,
  type AutocompleteDropdownOption,
} from "@/components/ui/autocomplete-dropdown";
import {
  BottomSheet,
  BottomSheetHeader,
  BottomSheetScrollView,
  type BottomSheetRef,
} from "@/components/ui/bottom-sheet";
import {
  AutofillField,
  LoadingBorder,
  RollingPriceInput,
  TypewriterInput,
} from "@/components/items/autofill-field";
import { ItemColorSelector } from "@/components/items/item-color-selector";
import { Button } from "@/components/ui/button";
import { CurrencyPicker } from "@/components/ui/currency-picker";
import { GuideTarget } from "@/components/user-guide/guide-target";
import { WishlistCreateEditSheet } from "@/components/wishlists/sheets/wishlist-create-edit-sheet";
import {
  useUserGuideStepCompletion,
  useUserGuideTargetRegistration,
} from "@/components/user-guide/user-guide-provider";
import { USER_GUIDE_STEP_IDS } from "@/components/user-guide/user-guide-config";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { ClearableInput } from "@/components/ui/clearable-input";
import { SingleImagePicker } from "@/components/ui/single-image-picker";
import { Text } from "@/components/ui/text";
import { ItemPrioritySelector } from "@/components/items/item-priority-selector";
import { useInfiniteListData } from "@/hooks/use-infinite-page";
import { useCreateItem, useUpdateItem } from "@/hooks/use-items";
import { useProGate } from "@/hooks/use-pro-gate";
import { useInfiniteMyWishlists, useWishlistById } from "@/hooks/use-wishlists";
import { useSettings } from "@/hooks/use-settings";
import {
  EMPTY_ITEM_FORM,
  getItemPriorityOptions,
  cleanAdditionalLinks,
  hasInvalidOptionalPrice,
  toItemFormValues,
} from "@/lib/items";
import { useImageUploadField } from "@/lib/image-upload";
import { hapticError, hapticSuccess } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { hasInvalidOptionalUrl, isValidHttpUrl } from "@/lib/urls";
import { WISHLIST_PAGE_SIZE } from "@/lib/wishlists";
import { resolveSupportedCurrency } from "@wishlist/backend/lib/currencies";
import { getItemColor } from "@wishlist/backend/lib/item-colors";
import type { Item, ItemFormValues } from "@wishlist/backend/types/item";
import type { Wishlist } from "@wishlist/backend/types/wishlist";
import { FREE_LIMITS, isPlanLimitError } from "@wishlist/backend/types/subscription";
import * as Clipboard from "expo-clipboard";
import { ClipboardPaste, Lock, Plus } from "lucide-react-native";
import { useGT } from "gt-react-native";
import * as React from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { ActivityIndicator, View } from "react-native";

/** Which scraped fields landed, keyed by the scrape request that filled them. */
type Autofill = {
  id: number;
  fields: Partial<Record<keyof ItemFormValues, true>>;
};

const NO_AUTOFILL: Autofill = { id: 0, fields: {} };

type ItemFormVariant = {
  showsProductLink: boolean;
  productLinkPosition: "top" | "middle" | null;
  showsDescription: boolean;
  showsWishlistPicker: boolean;
  scrapeDescription: boolean;
};

const DESCRIPTION_INPUT_MIN_HEIGHT = 96;
const DESCRIPTION_INPUT_MAX_HEIGHT = 192;
const DESCRIPTION_INPUT_VERTICAL_OFFSET = 12;

function clampDescriptionInputHeight(height: number) {
  return Math.max(
    DESCRIPTION_INPUT_MIN_HEIGHT,
    Math.min(DESCRIPTION_INPUT_MAX_HEIGHT, Math.ceil(height)),
  );
}

function estimateDescriptionInputHeight(value: string | null | undefined) {
  const description = value ?? "";
  if (!description.trim()) return DESCRIPTION_INPUT_MIN_HEIGHT;

  const estimatedLineCount = description
    .split("\n")
    .reduce((count, line) => count + Math.max(1, Math.ceil(line.length / 34)), 0);

  return clampDescriptionInputHeight(estimatedLineCount * 22 + DESCRIPTION_INPUT_VERTICAL_OFFSET);
}

function getItemFormVariant(
  mode: "create" | "edit",
  createSource: "scratch" | "link",
  hasWishlistId: boolean,
): ItemFormVariant {
  const isCreateFromLink = mode === "create" && createSource === "link";

  return {
    showsProductLink: mode === "edit" || createSource === "link",
    productLinkPosition: isCreateFromLink ? "top" : mode === "edit" ? "middle" : null,
    showsDescription: mode === "edit",
    showsWishlistPicker: mode === "create" && !hasWishlistId,
    scrapeDescription: mode === "edit",
  };
}

export function WishlistItemCreateEditSheet({
  mode,
  createSource = "link",
  wishlistId,
  item,
  initialUrl,
  open,
  onOpenChange,
}: {
  mode: "create" | "edit";
  createSource?: "scratch" | "link";
  /** When omitted in create mode, the sheet shows a wishlist picker. */
  wishlistId?: string;
  item?: Item | null;
  /** Create-mode product link to open with, scraped as soon as the sheet appears. */
  initialUrl?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useGT();
  const { requestLayoutMeasure } = useUserGuideTargetRegistration();
  const { isGated, isPro, openPaywall } = useProGate();
  const completeCreateItemStep = useUserGuideStepCompletion(USER_GUIDE_STEP_IDS.createItem);
  const { data: settings } = useSettings();
  const priorityOptions = React.useMemo(
    () => getItemPriorityOptions(t, settings?.selected_priorities),
    [settings?.selected_priorities, t],
  );
  const sheetRef = React.useRef<BottomSheetRef>(null);
  const isOnline = useIsOnline();
  const deferredLink = mode === "create" && createSource === "link" && !isOnline;
  const sheetScrollRef = useSheetScrollRef<SheetScrollViewType>(null);
  const createMutation = useCreateItem();
  const updateMutation = useUpdateItem();
  const isPending = createMutation.isPending || updateMutation.isPending;
  const error = createMutation.error ?? updateMutation.error;
  const { control, handleSubmit, reset, setValue, getFieldState } = useForm<ItemFormValues>({
    defaultValues: EMPTY_ITEM_FORM,
  });
  const values = useWatch({ control }) as ItemFormValues;
  const [descriptionInputHeight, setDescriptionInputHeight] = React.useState(
    DESCRIPTION_INPUT_MIN_HEIGHT,
  );
  const [selectedWishlist, setSelectedWishlist] = React.useState<Wishlist | null>(null);
  const form = React.useMemo(
    () => getItemFormVariant(mode, createSource, Boolean(wishlistId)),
    [createSource, mode, wishlistId],
  );
  const [wishlistSearch, setWishlistSearch] = React.useState("");
  const deferredWishlistSearch = React.useDeferredValue(wishlistSearch);
  const wishlistsQuery = useInfiniteMyWishlists(
    { search: deferredWishlistSearch },
    WISHLIST_PAGE_SIZE,
    { enabled: open && form.showsWishlistPicker },
  );
  const { items: wishlists, loadMore: loadMoreWishlists } = useInfiniteListData(wishlistsQuery);
  const wishlistDetailQuery = useWishlistById(wishlistId ?? "");
  const selectableWishlists = React.useMemo(() => {
    const available = wishlists.filter((wishlist) => wishlist.is_owner || wishlist.can_edit);
    return selectedWishlist && !available.some((wishlist) => wishlist.id === selectedWishlist.id)
      ? [selectedWishlist, ...available]
      : available;
  }, [selectedWishlist, wishlists]);
  const targetWishlistId = wishlistId || selectedWishlist?.id || "";
  const targetWishlist = wishlistDetailQuery.data ?? selectedWishlist ?? selectableWishlists[0];
  const [isScraping, setIsScraping] = React.useState(false);
  const imageUpload = useImageUploadField("item");
  const [scrapeError, setScrapeError] = React.useState<string | null>(null);
  const [autofill, setAutofill] = React.useState<Autofill>(NO_AUTOFILL);
  const autofillId = (field: keyof ItemFormValues) => (autofill.fields[field] ? autofill.id : 0);
  const currentUrlRef = React.useRef("");
  const lastScrapedUrlRef = React.useRef("");
  const scrapeRequestIdRef = React.useRef(0);
  const productLinkInvalid = form.showsProductLink && hasInvalidOptionalUrl(values.url);
  const imageUrlInvalid =
    !values.imageUrl.startsWith("file:") && hasInvalidOptionalUrl(values.imageUrl);
  const invalidAdditionalLinkIndexes = React.useMemo(
    () =>
      new Set(
        values.additionalLinks
          .map((link, index) => (hasInvalidOptionalUrl(link.url) ? index : null))
          .filter((index): index is number => index !== null),
      ),
    [values.additionalLinks],
  );
  const hasInvalidAdditionalLinks = invalidAdditionalLinkIndexes.size > 0;
  const originalPrice = mode === "edit" && item ? (item.price?.trim() ?? "") : "";
  const priceInvalid =
    values.price.trim() !== originalPrice && hasInvalidOptionalPrice(values.price);
  const canSubmit =
    !isPending &&
    !imageUpload.isUploading &&
    (values.name.trim() !== "" || (deferredLink && isValidHttpUrl(values.url.trim()))) &&
    (!form.showsWishlistPicker || targetWishlistId !== "") &&
    !productLinkInvalid &&
    !imageUrlInvalid &&
    !priceInvalid &&
    !hasInvalidAdditionalLinks;

  React.useEffect(() => {
    if (open) {
      const nextValues =
        mode === "edit"
          ? toItemFormValues(item ?? undefined)
          : { ...EMPTY_ITEM_FORM, priority_id: null, url: initialUrl ?? "" };
      reset(nextValues);
      setDescriptionInputHeight(estimateDescriptionInputHeight(nextValues.description));
      setSelectedWishlist(null);
      setWishlistSearch("");
      setScrapeError(null);
      setAutofill(NO_AUTOFILL);
      imageUpload.reset();
      currentUrlRef.current = nextValues.url.trim();
      // An existing item's link has already produced the values in the form, but a create-mode
      // link has not — leaving this empty is what lets the scrape effect pick up `initialUrl`.
      lastScrapedUrlRef.current = mode === "edit" ? nextValues.url.trim() : "";
    }
  }, [createSource, imageUpload.reset, initialUrl, item, mode, open, reset]);

  React.useEffect(() => {
    if (
      !open ||
      !form.showsWishlistPicker ||
      selectedWishlist ||
      deferredWishlistSearch ||
      selectableWishlists.length === 0
    ) {
      return;
    }

    setSelectedWishlist(selectableWishlists[0]);
  }, [
    deferredWishlistSearch,
    form.showsWishlistPicker,
    open,
    selectableWishlists,
    selectedWishlist,
  ]);

  // Priority options can arrive after the sheet opens (they come from settings),
  // so defaulting can't happen in the open/reset effect above.
  React.useEffect(() => {
    if (!open || mode !== "create" || !isPro || priorityOptions.length === 0) return;
    if (priorityOptions.some((option) => option.priority_id === values.priority_id)) return;

    setValue("priority_id", priorityOptions[0].priority_id);
  }, [isPro, mode, open, priorityOptions, setValue, values.priority_id]);

  React.useEffect(() => {
    currentUrlRef.current = values.url.trim();
  }, [values.url]);

  React.useEffect(() => {
    const url = values.url.trim();
    if (
      !isOnline ||
      !open ||
      !form.showsProductLink ||
      url === "" ||
      !isValidHttpUrl(url) ||
      url === lastScrapedUrlRef.current
    ) {
      return;
    }

    const timeoutId = setTimeout(() => {
      void handleScrape(url);
    }, 500);

    return () => clearTimeout(timeoutId);
  }, [form.showsProductLink, isOnline, open, values.url]);

  if (!open) return null;

  function patchValues(patch: Partial<ItemFormValues>) {
    for (const [key, value] of Object.entries(patch)) {
      setValue(key as keyof ItemFormValues, value as never);
    }
  }

  function clearProductLinkAndScraperFields() {
    scrapeRequestIdRef.current += 1;
    setIsScraping(false);
    setScrapeError(null);
    setAutofill(NO_AUTOFILL);
    imageUpload.onClear();
    lastScrapedUrlRef.current = "";
    patchValues({
      url: "",
      name: "",
      description: "",
      imageUrl: "",
      price: "",
      currency: EMPTY_ITEM_FORM.currency,
      discountPrice: EMPTY_ITEM_FORM.discountPrice,
      hasDiscount: EMPTY_ITEM_FORM.hasDiscount,
      discountEndDate: EMPTY_ITEM_FORM.discountEndDate,
    });
  }

  const canClearScrapedFields =
    form.productLinkPosition === "top" &&
    (values.url.trim() !== "" ||
      values.name.trim() !== "" ||
      values.description.trim() !== "" ||
      values.imageUrl.trim() !== "" ||
      values.price.trim() !== "" ||
      values.discountPrice.trim() !== "" ||
      values.discountEndDate.trim() !== "" ||
      values.hasDiscount);

  function handleClose() {
    void sheetRef.current?.dismiss();
  }

  async function pasteProductLink() {
    const clipboardText = (await Clipboard.getStringAsync()).trim();

    if (!clipboardText) {
      setScrapeError(t("Clipboard is empty."));
      return;
    }

    setScrapeError(null);
    patchValues({ url: clipboardText });
  }

  const productLinkField = form.showsProductLink ? (
    <View className={cn("gap-2", form.productLinkPosition === "top" && "mt-2")}>
      <Controller
        control={control}
        name="url"
        render={({ field: { onChange, value } }) => (
          // Matches ClearableInput's `rounded-md`.
          <LoadingBorder loading={isScraping} radius={12}>
            <ClearableInput
              value={value}
              onChangeText={(url) => {
                onChange(url);
                if (scrapeError) setScrapeError(null);
              }}
              placeholder={t("Product URL")}
              autoCapitalize="none"
              keyboardType="url"
              returnKeyType="done"
              containerClassName={cn("border-primary", productLinkInvalid && "border-destructive")}
              showClear={canClearScrapedFields && !isScraping && !isPending}
              onClear={clearProductLinkAndScraperFields}
              clearLabel={t("Clear product link and autofill")}
              trailing={
                value.trim() === "" ? (
                  <Button
                    variant="ghost"
                    onPress={() => void pasteProductLink()}
                    hitSlop={8}
                    className="-me-1.5 h-8 shrink-0 gap-1.5 rounded-full px-2.5"
                  >
                    <Icon as={ClipboardPaste} className="size-4 text-brand" />
                    <Text className="text-sm font-semibold text-brand">{t("Paste")}</Text>
                  </Button>
                ) : null
              }
            />
          </LoadingBorder>
        )}
      />
      {productLinkInvalid ? (
        <Text className="text-sm font-semibold text-destructive">{t("Enter a valid URL")}</Text>
      ) : scrapeError ? (
        <Text className="text-sm font-semibold text-destructive">{scrapeError}</Text>
      ) : null}
    </View>
  ) : null;

  async function handleScrape(url: string) {
    if (!url) return;
    if (!isValidHttpUrl(url)) {
      setScrapeError(t("Enter a valid URL"));
      return;
    }

    const requestId = scrapeRequestIdRef.current + 1;
    scrapeRequestIdRef.current = requestId;
    setIsScraping(true);
    setScrapeError(null);
    lastScrapedUrlRef.current = url;

    try {
      const product = await scrapeProductLink(url);
      const isEmpty =
        !product.title &&
        !(form.scrapeDescription && product.description) &&
        !product.image &&
        !product.price;

      if (isEmpty) {
        if (requestId === scrapeRequestIdRef.current && currentUrlRef.current === url) {
          setScrapeError(t("Could not fetch product data"));
        }
        return;
      }

      if (requestId !== scrapeRequestIdRef.current || currentUrlRef.current !== url) return;

      if (product.image) {
        imageUpload.onClear();
      }
      const scrapedCurrency = resolveSupportedCurrency(product.currency);
      const scrapedValues: Partial<ItemFormValues> = {
        ...(product.title ? { name: product.title } : {}),
        ...(form.scrapeDescription && product.description
          ? { description: product.description }
          : {}),
        ...(product.image ? { imageUrl: product.image } : {}),
        ...(product.price ? { price: product.price } : {}),
        // The scraper can report a symbol or a currency we don't offer; keep the current
        // selection in that case rather than autofilling something we can't represent.
        ...(scrapedCurrency ? { currency: scrapedCurrency } : {}),
      };
      patchValues({
        ...scrapedValues,
        discountPrice: product.discount_price ?? "",
        hasDiscount: product.has_discount,
        discountEndDate: product.discount_end_date ?? "",
      });
      setAutofill({
        id: requestId,
        fields: Object.fromEntries(Object.keys(scrapedValues).map((key) => [key, true])),
      });
      // The photo pushes the rest of the form down; open the sheet fully so it stays in view.
      if (mode === "create" && product.image) void sheetRef.current?.resize(1);
      hapticSuccess();
    } catch (error) {
      if (requestId === scrapeRequestIdRef.current && currentUrlRef.current === url) {
        hapticError();
        setScrapeError(error instanceof Error ? error.message : t("Could not fetch product data"));
      }
    } finally {
      if (requestId === scrapeRequestIdRef.current) {
        setIsScraping(false);
      }
    }
  }

  async function submitForm(formValues: ItemFormValues) {
    const name = formValues.name.trim() || (deferredLink ? formValues.url.trim() : "");
    if (!canSubmit) return;
    if (
      mode === "create" &&
      isGated &&
      (targetWishlist?.items_count ?? 0) >= FREE_LIMITS.maxItemsPerWishlist
    ) {
      openPaywall();
      return;
    }

    const imageUrl = await imageUpload.resolveImageUrl(formValues.imageUrl);
    if (imageUrl === undefined) return;

    const payload = {
      name,
      description: form.showsDescription ? formValues.description.trim() || null : null,
      ...(mode === "edit" && formValues.price.trim() === originalPrice
        ? {}
        : { price: formValues.price.trim() || null }),
      priority_id: mode === "create" && isGated ? null : formValues.priority_id,
      image_url: imageUrl,
      url: formValues.url.trim() || null,
      currency:
        deferredLink && !getFieldState("currency").isDirty
          ? null
          : formValues.currency.trim() || null,
      discount_price: formValues.discountPrice.trim() || null,
      has_discount: formValues.hasDiscount,
      discount_end_date: formValues.discountEndDate.trim() || null,
      additional_links:
        mode === "create" && isGated ? [] : cleanAdditionalLinks(formValues.additionalLinks),
      color_index: formValues.colorIndex,
    };

    if (mode === "edit" && item) {
      updateMutation.mutate(
        { id: item.id, updates: payload },
        {
          onSuccess: () => {
            hapticSuccess();
            void imageUpload.commitPendingUpload(item.image_url);
            handleClose();
          },
          onError: () => {
            hapticError();
            void imageUpload.discardPendingUpload();
          },
        },
      );
      return;
    }

    createMutation.mutate(
      {
        wishlist_id: targetWishlistId,
        ...payload,
        fillFromLink: deferredLink,
      },
      {
        onSuccess: () => {
          hapticSuccess();
          void imageUpload.commitPendingUpload();
          completeCreateItemStep();
          handleClose();
        },
        onError: (error) => {
          hapticError();
          void imageUpload.discardPendingUpload();
          if (isPlanLimitError(error)) openPaywall();
        },
      },
    );
  }

  return (
    <BottomSheet
      ref={sheetRef}
      scrollableRef={sheetScrollRef}
      detents={[0.75, 0.94]}
      onDidPresent={requestLayoutMeasure}
      onDetentChange={requestLayoutMeasure}
      onDidDismiss={() => onOpenChange(false)}
      header={<BottomSheetHeader title={mode === "edit" ? t("Edit item") : t("Add an item")} />}
      footer={
        <View className="w-full flex-row items-stretch gap-2 border-t border-border-subtle bg-bg-elevated px-5 pt-3">
          <Button
            className="min-w-0 flex-1"
            variant="outline"
            disabled={isPending}
            onPress={handleClose}
          >
            <Text>{t("Cancel")}</Text>
          </Button>
          <GuideTarget
            id="create-item-submit"
            borderRadius={6}
            portalTooltipAnchor="footer"
            style={{ flex: 1 }}
          >
            <Button
              className="min-w-0 flex-1"
              disabled={!canSubmit}
              onPress={handleSubmit(submitForm)}
            >
              {isPending || imageUpload.isUploading ? (
                <ActivityIndicator colorClassName="accent-primary-foreground" />
              ) : null}
              <Text>{mode === "edit" ? t("Save changes") : t("Create item")}</Text>
            </Button>
          </GuideTarget>
        </View>
      }
    >
      <BottomSheetScrollView
        ref={sheetScrollRef}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-5 px-5 pb-3"
      >
        {form.productLinkPosition === "top" ? productLinkField : null}

        <Field label={t("Name")}>
          <AutofillField loading={isScraping} fillId={autofillId("name")} order={0}>
            <Controller
              control={control}
              name="name"
              render={({ field: { onChange, value } }) => (
                <TypewriterInput
                  value={value}
                  runId={autofillId("name")}
                  order={0}
                  onChangeText={onChange}
                  placeholder={t("e.g. Noise-cancelling headphones")}
                />
              )}
            />
          </AutofillField>
        </Field>

        {form.showsWishlistPicker ? (
          <Field label={t("Wishlist")}>
            <WishlistPickerField
              value={selectedWishlist?.id ?? ""}
              wishlists={selectableWishlists}
              query={wishlistSearch}
              isLoading={wishlistsQuery.isLoading}
              isLoadingMore={wishlistsQuery.isFetchingNextPage}
              onEndReached={loadMoreWishlists}
              onQueryChange={setWishlistSearch}
              onChange={setSelectedWishlist}
            />
          </Field>
        ) : null}

        {form.productLinkPosition === "middle" ? productLinkField : null}

        <Field label={t("Image")}>
          <AutofillField
            loading={isScraping}
            fillId={autofillId("imageUrl")}
            order={1}
            radiusClassName="rounded-xl"
          >
            <SingleImagePicker
              borderColor={getItemColor(values.colorIndex)}
              previewUri={
                imageUpload.pickedImage?.uri ?? (imageUrlInvalid ? null : values.imageUrl.trim())
              }
              pickLabel={t("Choose image")}
              changeLabel={t("Change image")}
              onPick={(image) => {
                imageUpload.onPick(image);
                patchValues({ imageUrl: "" });
              }}
              onClear={() => {
                imageUpload.onClear();
                patchValues({ imageUrl: "" });
              }}
              onError={imageUpload.onError}
            />
          </AutofillField>
          {imageUrlInvalid ? (
            <Text className="text-xs font-semibold text-destructive">{t("Enter a valid URL")}</Text>
          ) : null}
          {imageUpload.error ? (
            <Text className="text-xs font-semibold text-destructive">{imageUpload.error}</Text>
          ) : null}
        </Field>

        {form.showsDescription ? (
          <Field label={t("Description")}>
            <AutofillField loading={isScraping} fillId={autofillId("description")} order={2}>
              <Controller
                control={control}
                name="description"
                render={({ field: { onChange, value } }) => (
                  <Input
                    value={value}
                    onChangeText={onChange}
                    onFocus={() => void sheetRef.current?.resize(1)}
                    placeholder={t("Add details, size, color...")}
                    multiline
                    onContentSizeChange={(event) => {
                      setDescriptionInputHeight(
                        clampDescriptionInputHeight(
                          event.nativeEvent.contentSize.height + DESCRIPTION_INPUT_VERTICAL_OFFSET,
                        ),
                      );
                    }}
                    className="items-start py-3"
                    style={{ height: descriptionInputHeight }}
                    textAlignVertical="top"
                  />
                )}
              />
            </AutofillField>
          </Field>
        ) : null}

        <View className="flex-row gap-3">
          <Field label={t("Price")} className="min-w-0 basis-0 flex-1">
            <AutofillField loading={isScraping} fillId={autofillId("price")} order={3}>
              <Controller
                control={control}
                name="price"
                render={({ field: { onChange, value } }) => (
                  <RollingPriceInput
                    value={value}
                    runId={autofillId("price")}
                    order={3}
                    onChangeText={onChange}
                    placeholder={t("199")}
                    keyboardType="decimal-pad"
                    className={cn(priceInvalid && "border-destructive")}
                  />
                )}
              />
            </AutofillField>
            {priceInvalid ? (
              <Text className="text-xs font-semibold text-destructive">
                {t("Enter a valid price")}
              </Text>
            ) : null}
          </Field>
          <Field label={t("Currency")} className="min-w-0 basis-0 flex-1">
            <AutofillField loading={isScraping} fillId={autofillId("currency")} order={4}>
              <Controller
                control={control}
                name="currency"
                render={({ field: { onChange, value } }) => (
                  <CurrencyPicker value={value} onValueChange={onChange} />
                )}
              />
            </AutofillField>
          </Field>
        </View>

        {isGated ? (
          <ProFeatureButton label={t("Premium: Set item priority")} onPress={openPaywall} />
        ) : (
          <Field label={t("Priority")}>
            <Controller
              control={control}
              name="priority_id"
              render={({ field: { onChange, value } }) => (
                <ItemPrioritySelector
                  priorityOptions={priorityOptions}
                  value={value}
                  onChange={onChange}
                />
              )}
            />
            <Text className="text-xs text-text-muted">
              {t("You can have up to 3 starred items in one wishlist.")}
            </Text>
          </Field>
        )}

        <Field label={t("Border color")}>
          <Controller
            control={control}
            name="colorIndex"
            render={({ field: { onChange, value } }) => (
              <ItemColorSelector value={value} onChange={onChange} />
            )}
          />
        </Field>

        {isGated ? (
          <ProFeatureButton label={t("Premium: Add multiple links")} onPress={openPaywall} />
        ) : (
          <Field label={t("Additional links")}>
            <View className="gap-2">
              {values.additionalLinks.map((link, index) => (
                <View key={index} className="gap-1">
                  <Controller
                    control={control}
                    name={`additionalLinks.${index}.url`}
                    render={({ field: { onChange, value } }) => (
                      <ClearableInput
                        value={value}
                        onChangeText={onChange}
                        placeholder={t("https://...")}
                        autoCapitalize="none"
                        keyboardType="url"
                        invalid={invalidAdditionalLinkIndexes.has(index)}
                        // Removes the whole row rather than just blanking it — an empty
                        // link field is not something the user would want left behind.
                        showClear
                        onClear={() =>
                          patchValues({
                            additionalLinks: values.additionalLinks.filter(
                              (_, itemIndex) => itemIndex !== index,
                            ),
                          })
                        }
                        clearLabel={t("Remove link")}
                      />
                    )}
                  />
                  {invalidAdditionalLinkIndexes.has(index) ? (
                    <Text className="text-xs font-semibold text-destructive">
                      {t("Enter a valid URL")}
                    </Text>
                  ) : null}
                </View>
              ))}
              <Button
                variant="outline"
                onPress={() =>
                  patchValues({
                    additionalLinks: [...values.additionalLinks, { url: "" }],
                  })
                }
              >
                <Icon as={Plus} className="size-4 text-text" />
                <Text>{t("Add another link")}</Text>
              </Button>
            </View>
          </Field>
        )}

        {error ? (
          <Text className="text-sm font-semibold text-destructive">
            {error.message === "You can have up to 3 starred items in one wishlist."
              ? t("You can have up to 3 starred items in one wishlist.")
              : error.message}
          </Text>
        ) : null}
      </BottomSheetScrollView>
    </BottomSheet>
  );
}

function ProFeatureButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Button
      variant="tinted"
      onPress={onPress}
      className="justify-start border border-brand-button-border bg-brand-button"
    >
      <Icon as={Lock} className="size-4 text-brand-button-foreground" />
      <Text className="font-bold text-brand-button-foreground">{label}</Text>
    </Button>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <View className={className ? `gap-2 ${className}` : "gap-2"}>
      <Text className="text-sm font-bold text-text">{label}</Text>
      {children}
    </View>
  );
}

function WishlistPickerField({
  value,
  wishlists,
  query,
  isLoading,
  isLoadingMore,
  onEndReached,
  onQueryChange,
  onChange,
}: {
  value: string;
  wishlists: Wishlist[];
  query: string;
  isLoading: boolean;
  isLoadingMore: boolean;
  onEndReached: () => void;
  onQueryChange: (query: string) => void;
  onChange: (wishlist: Wishlist) => void;
}) {
  const t = useGT();
  const options = React.useMemo<AutocompleteDropdownOption[]>(
    () =>
      wishlists.map((wishlist) => ({
        value: wishlist.id,
        label: wishlist.title,
        keywords: wishlist.description ? [wishlist.description] : undefined,
        trailing:
          (wishlist.items_count ?? 0) === 1
            ? t("1 item")
            : t("{count} items", { count: wishlist.items_count ?? 0 }),
        imageUrl: wishlist.image_url,
      })),
    [t, wishlists],
  );
  const selectedOption = options.find((option) => option.value === value) ?? null;
  const [createTitle, setCreateTitle] = React.useState<string | null>(null);

  return (
    <>
      <AutocompleteDropdown
        value={selectedOption}
        onValueChange={(option) => {
          const wishlist = wishlists.find((candidate) => candidate.id === option.value);
          if (wishlist) onChange(wishlist);
        }}
        options={options}
        placeholder={t("Search wishlists")}
        sheetTitle={t("Select a wishlist")}
        emptyText={query.trim() ? t("No wishlists found") : t("You don't have any wishlists yet.")}
        createAction={{
          label: (search) =>
            search ? t('Create "{title}"', { title: search }) : t("Create a wishlist"),
          onPress: setCreateTitle,
        }}
        attached
        maxVisibleOptions={4}
        optionClassName="min-h-12 py-3"
        isLoading={isLoading}
        isLoadingMore={isLoadingMore}
        onEndReached={onEndReached}
        onQueryChange={onQueryChange}
      />
      <WishlistCreateEditSheet
        mode="create"
        open={createTitle !== null}
        initialTitle={createTitle ?? undefined}
        onOpenChange={(open) => {
          if (!open) setCreateTitle(null);
        }}
        onCreated={onChange}
      />
    </>
  );
}
