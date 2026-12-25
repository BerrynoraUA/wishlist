import { PACKAGING_DESIGNS, type Packaging } from "@/components/items/gift-packaging-geometry";
import type { PackagingDesign } from "@/components/items/gift-packaging-shapes";
import { PREFERENCE_KEYS, preferencesStorage } from "@/lib/storage";

/**
 * Packing picks a design at random. Unpacking plays back the one this item was packed with,
 * or any of them when it was packed on another device.
 */
export function chooseGiftDesign(packaging: Packaging, itemId: string, packs: boolean) {
  const designs = PACKAGING_DESIGNS[packaging];
  const key = PREFERENCE_KEYS.giftDesign(packaging, itemId);
  const remembered = packs ? undefined : designs[preferencesStorage.getNumber(key) ?? -1];
  return remembered ?? designs[Math.floor(Math.random() * designs.length)]!;
}

export function rememberGiftDesign(packaging: Packaging, itemId: string, design: PackagingDesign) {
  const index = PACKAGING_DESIGNS[packaging].indexOf(design);
  preferencesStorage.set(PREFERENCE_KEYS.giftDesign(packaging, itemId), index);
}
