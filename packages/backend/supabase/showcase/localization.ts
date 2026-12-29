/**
 * Localizes showcase fixture records (wishlist titles, item names, descriptions, Secret
 * Santa event names, notifications) to match the active capture language.
 */

const TRANSLATIONS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  fr: {
    Birthday: "Anniversaire",
    "A few ideas — no pressure 🙂": "Quelques idées — sans pression 🙂",
    "For the flat": "Pour l'appart",
    "Things to pick up eventually": "Des choses à prendre un jour",
    "Reading upgrades": "Coin lecture",
    "For the commute and holidays": "Pour les trajets et les vacances",
    "Bike bits": "Équipement vélo",
    "For the commute": "Pour les trajets",
    Housewarming: "Crémaillère",
    "Cycling kit": "Tenue vélo",
    "Family Secret Santa": "Secret Santa en famille",
    "Studio gift swap": "Échange de cadeaux au studio",
    "Fujifilm Instax Mini 12 Camera": "Appareil Fujifilm Instax Mini 12",
    "Mint green, plus film if you're feeling generous":
      "Vert menthe, avec un pack de films si possible",
    "Owala FreeSip Water Bottle (32 oz)": "Gourde Owala FreeSip (950 ml)",
    "My new emotional support water bottle": "Ma nouvelle gourde préférée",
    "LEGO Botanicals Bonsai Tree": "LEGO Botanicals Bonsaï",
    "A plant I actually can't kill": "Une plante impossible à rater",
    'Dunder Mifflin "World\'s Best Boss" Mug': "Mug Dunder Mifflin « Meilleur Patron »",
    "Definitely did not buy this for myself": "Promis, je ne l'ai pas acheté moi-même",
    "Oversized Wearable Hoodie Blanket": "Plaid pull oversize",
    "Winter uniform, do not perceive me": "Mon uniforme d'hiver",
    "For pretending I can't hear anyone": "Pour faire semblant de ne rien entendre",
    "Giant Tortilla Burrito Blanket": "Plaid Burrito Tortilla géant",
    "Yes, I want to become a human burrito": "Oui, je veux devenir un burrito géant",
    "Marshall Emberton II Speaker": "Enceinte Marshall Emberton II",
    "Squishy Lying Duck Night Light": "Veilleuse canard toute douce",
    "He looks how I feel on Mondays": "Exactement ma tête le lundi matin",
    "Dash Mini Waffle Maker": "Mini gaufrier Dash",
    "Potted Monstera in Ceramic Planter": "Monstera en pot céramique",
    "Ninja DualZone Air Fryer": "Friteuse sans huile Ninja DualZone",
    "Mostly things I would otherwise lose in my tabs.":
      "Surtout des idées que j'oublierais dans mes onglets.",
    "Jamie reserved something from your Birthday wishlist":
      "Jamie a réservé un cadeau sur votre liste Anniversaire",
    "Nora Patel sent you a friend request": "Nora Patel vous a envoyé une demande d'ami",
  },
  de: {
    Birthday: "Geburtstag",
    "A few ideas — no pressure 🙂": "Ein paar Ideen — ganz entspannt 🙂",
    "For the flat": "Für die Wohnung",
    "Things to pick up eventually": "Dinge für später",
    "Reading upgrades": "Fürs Lesen",
    "For the commute and holidays": "Für unterwegs und den Urlaub",
    "Bike bits": "Fürs Fahrrad",
    "For the commute": "Für den Arbeitsweg",
    Housewarming: "Einweihung",
    "Cycling kit": "Rad-Ausrüstung",
    "Family Secret Santa": "Familien-Wichteln",
    "Studio gift swap": "Studio-Wichteln",
    "Fujifilm Instax Mini 12 Camera": "Fujifilm Instax Mini 12 Kamera",
    "Mint green, plus film if you're feeling generous": "Mintgrün, gern auch mit Film",
    "Owala FreeSip Water Bottle (32 oz)": "Owala FreeSip Trinkflasche (950 ml)",
    "My new emotional support water bottle": "Meine neue Lieblingstrinkflasche",
    "LEGO Botanicals Bonsai Tree": "LEGO Botanicals Bonsai-Baum",
    "A plant I actually can't kill": "Eine Pflanze, die immer überlebt",
    'Dunder Mifflin "World\'s Best Boss" Mug': "Dunder Mifflin Tasse „Bester Chef“",
    "Definitely did not buy this for myself": "Definitiv nicht für mich selbst gekauft",
    "Oversized Wearable Hoodie Blanket": "Oversize-Kuschelpullover",
    "Winter uniform, do not perceive me": "Meine Winteruniform",
    "For pretending I can't hear anyone": "Um entspannt abzuschalten",
    "Giant Tortilla Burrito Blanket": "Riesige Tortilla-Burrito-Decke",
    "Yes, I want to become a human burrito": "Ja, ich möchte ein Burrito sein",
    "Marshall Emberton II Speaker": "Marshall Emberton II Lautsprecher",
    "Squishy Lying Duck Night Light": "Weiches Enten-Nachtlicht",
    "He looks how I feel on Mondays": "Genau mein Montagmorgen-Gefühl",
    "Dash Mini Waffle Maker": "Dash Mini-Waffeleisen",
    "Potted Monstera in Ceramic Planter": "Monstera im Keramiktopf",
    "Ninja DualZone Air Fryer": "Ninja DualZone Heißluftfritteuse",
    "Mostly things I would otherwise lose in my tabs.":
      "Meistens Dinge, die ich sonst in meinen Tabs verliere.",
    "Jamie reserved something from your Birthday wishlist":
      "Jamie hat etwas von deiner Geburtstagsliste reserviert",
    "Nora Patel sent you a friend request": "Nora Patel hat dir eine Freundschaftsanfrage gesendet",
  },
  es: {
    Birthday: "Cumpleaños",
    "A few ideas — no pressure 🙂": "Algunas ideas — sin presión 🙂",
    "For the flat": "Para el piso",
    "Things to pick up eventually": "Cosas para conseguir pronto",
    "Reading upgrades": "Para leer mejor",
    "For the commute and holidays": "Para el camino y vacaciones",
    "Bike bits": "Accesorios de bici",
    "For the commute": "Para ir al trabajo",
    Housewarming: "Inauguración",
    "Cycling kit": "Equipo de ciclismo",
    "Family Secret Santa": "Amigo invisible familiar",
    "Studio gift swap": "Intercambio del estudio",
    "Fujifilm Instax Mini 12 Camera": "Cámara Fujifilm Instax Mini 12",
    "Mint green, plus film if you're feeling generous": "Verde menta, con película si te animas",
    "Owala FreeSip Water Bottle (32 oz)": "Botella Owala FreeSip (950 ml)",
    "My new emotional support water bottle": "Mi nueva botella favorita",
    "LEGO Botanicals Bonsai Tree": "LEGO Botanicals Árbol Bonsái",
    "A plant I actually can't kill": "Una planta imposible de descuidar",
    'Dunder Mifflin "World\'s Best Boss" Mug': "Taza Dunder Mifflin «Mejor Jefe»",
    "Definitely did not buy this for myself": "Prometo que no me la compré yo",
    "Oversized Wearable Hoodie Blanket": "Sudadera manta oversize",
    "Winter uniform, do not perceive me": "Mi uniforme de invierno",
    "For pretending I can't hear anyone": "Para desconectar del mundo",
    "Giant Tortilla Burrito Blanket": "Manta Burrito Tortilla gigante",
    "Yes, I want to become a human burrito": "Sí, quiero ser un burrito gigante",
    "Marshall Emberton II Speaker": "Altavoz Marshall Emberton II",
    "Squishy Lying Duck Night Light": "Luz nocturna de pato suave",
    "He looks how I feel on Mondays": "Exactamente mi cara los lunes",
    "Dash Mini Waffle Maker": "Mini gofrera Dash",
    "Potted Monstera in Ceramic Planter": "Monstera en maceta de cerámica",
    "Ninja DualZone Air Fryer": "Freidora de aire Ninja DualZone",
    "Mostly things I would otherwise lose in my tabs.":
      "Sobre todo ideas que perdería entre pestañas.",
    "Jamie reserved something from your Birthday wishlist":
      "Jamie reservó algo de tu lista Cumpleaños",
    "Nora Patel sent you a friend request": "Nora Patel te envió una solicitud de amistad",
  },
};

const LOCALIZABLE_FIELDS = new Set([
  "title",
  "name",
  "description",
  "wishlist",
  "wishlist_title",
  "bio",
  "text",
]);

let activeShowcaseLocale = "en";

export function setShowcaseLocale(locale: string): void {
  activeShowcaseLocale = locale.split("-")[0]?.toLowerCase() || "en";
}

export function getShowcaseLocale(): string {
  return activeShowcaseLocale;
}

export function localizeShowcaseString(value: string, locale = activeShowcaseLocale): string {
  const normalized = locale.split("-")[0]?.toLowerCase() || "en";
  return TRANSLATIONS[normalized]?.[value] ?? value;
}

export function localizeShowcaseData<T>(value: T, locale = activeShowcaseLocale): T {
  const normalized = locale.split("-")[0]?.toLowerCase() || "en";
  if (normalized === "en" || !TRANSLATIONS[normalized]) return value;
  if (Array.isArray(value)) {
    return value.map((entry) => localizeShowcaseData(entry, normalized)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (typeof entry === "string" && LOCALIZABLE_FIELDS.has(key)) {
        out[key] = localizeShowcaseString(entry, normalized);
      } else if (entry && typeof entry === "object") {
        out[key] = localizeShowcaseData(entry, normalized);
      } else {
        out[key] = entry;
      }
    }
    return out as T;
  }
  return value;
}
