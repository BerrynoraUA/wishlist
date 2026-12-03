import type { ReactNode } from "react";
import type { ItemCardPriority } from "@/lib/helpers/item-card";

export type ItemCardData = {
  id: string;
  name: string;
  image: string | null;
  price: string | number | null;
  store: string | null;
  url: string | null;
  shareUrl: string | null;
  description: string | null;
  priority: ItemCardPriority;
  discountPrice: string | number | null;
  discountEndDate: string | null;
  currency: string | null;
  status: number | null;
  isReserved: boolean;
  reservedBy: string | null;
  reservedByName: string | null;
  /** Index into ITEM_COLORS: the glow the owner picked, or null for a plain card. */
  colorIndex: number | null;
};

export type ItemCardProps = ItemCardData & {
  variant?: "discover" | "reserved" | "wishlist";
  showDiscountBadge?: boolean;
  isOwner?: boolean;
  /** Pro opt-in: let the owner see reservations on their own wishlist. */
  showOwnerReservation?: boolean;
  /** Owner with spoilers off: the server refuses gift actions on others' reservations, so hide them. */
  hideOthersReservation?: boolean;
  reservedByCurrentUser?: boolean;
  mode?: "reserved" | "purchased";
  onToggleReserve?: (id: string) => void;
  onToggleBought?: (id: string) => void;
  onDelete?: (id: string) => void;
  onEdit?: () => void;
  autoOpen?: boolean;
  onAutoOpenHandled?: (id: string) => void;
  renderDetailModal?: (opts: { open: boolean; onClose: () => void }) => ReactNode;
};
