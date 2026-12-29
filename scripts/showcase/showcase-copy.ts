import type { ShowcaseScene } from "./showcase.config.ts";

interface GalleryCopy {
  readonly headlines: Readonly<Record<ShowcaseScene, readonly [string, string]>>;
  readonly heroRight: readonly [string, string];
  readonly heroReserved: string;
}

export const SHOWCASE_COPY = {
  en: {
    headlines: {
      wishlists: ["Your wishlists,", "all in one place"],
      "item-link": ["Save a gift", "from any shop"],
      discover: ["Pick a gift.", "Skip duplicates."],
      wishlist: ["Share your list", "with your people"],
      share: ["Found a gift?", "Share it to Wishlane"],
      "secret-santa-event": ["Secret Santa,", "sorted."],
    },
    heroRight: ["Every wish,", "ready to share"],
    heroReserved: "Reserved",
  },
  fr: {
    headlines: {
      wishlists: ["Toutes vos listes", "au même endroit"],
      "item-link": ["Gardez vos idées", "de toutes les boutiques"],
      discover: ["Offrez le bon cadeau,", "sans doublon"],
      wishlist: ["Partagez votre liste", "avec vos proches"],
      share: ["Une idée cadeau ?", "Partagez-la sur Wishlane"],
      "secret-santa-event": ["Un Secret Santa", "sans prise de tête"],
    },
    heroRight: ["Chaque envie,", "prête à partager"],
    heroReserved: "Réservé",
  },
  de: {
    headlines: {
      wishlists: ["Alle Wunschlisten", "an einem Ort"],
      "item-link": ["Geschenke merken", "aus jedem Shop"],
      discover: ["Passende Geschenke", "ohne Dopplungen"],
      wishlist: ["Teile deine Liste", "mit deinen Liebsten"],
      share: ["Geschenk gefunden?", "Teile es mit Wishlane"],
      "secret-santa-event": ["Wichteln leicht", "gemacht"],
    },
    heroRight: ["Jeder Wunsch,", "bereit zum Teilen"],
    heroReserved: "Reserviert",
  },
  es: {
    headlines: {
      wishlists: ["Todas tus listas", "en un solo lugar"],
      "item-link": ["Guarda regalos", "de cualquier tienda"],
      discover: ["Acierta con el regalo", "sin repetir"],
      wishlist: ["Comparte tus listas", "con los tuyos"],
      share: ["¿Una idea de regalo?", "Compártela a Wishlane"],
      "secret-santa-event": ["Amigo invisible", "sin complicaciones"],
    },
    heroRight: ["Cada deseo,", "listo para compartir"],
    heroReserved: "Reservado",
  },
} as const satisfies Readonly<Record<string, GalleryCopy>>;

export type ShowcaseLocale = keyof typeof SHOWCASE_COPY;

export function isShowcaseLocale(value: string): value is ShowcaseLocale {
  return Object.hasOwn(SHOWCASE_COPY, value);
}
