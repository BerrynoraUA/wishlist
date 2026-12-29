/**
 * The gifts a showcase build shows, grouped by theme. `EXPO_PUBLIC_SHOWCASE_ITEM_SET`
 * picks one when the JavaScript is bundled, so the same flows can be recorded with
 * different gifts. Free of imports, like `./constants.ts`, so Node can load it directly.
 */

export interface ShowcaseGift {
  readonly title: string;
  readonly description: string;
  readonly price: string;
  readonly store: string;
  readonly url: string;
  readonly imageAsset: string;
}

interface ShowcaseItemSet {
  /** The owner's own Birthday list, top to bottom. */
  readonly birthday: readonly [
    ShowcaseGift,
    ShowcaseGift,
    ShowcaseGift,
    ShowcaseGift,
    ShowcaseGift,
  ];
  /**
   * The first and third gifts on Jamie's list. Both are also the Secret Santa
   * suggestions, so each has to cost less than the event's USD 50 budget.
   */
  readonly jamie: readonly [ShowcaseGift, ShowcaseGift];
  /** What the create-from-link flow fills in. */
  readonly link: ShowcaseGift;
  /** Where the shop page shared from Android files that gift. */
  readonly linkCategory: string;
}

const BOSS_MUG: ShowcaseGift = {
  title: 'Dunder Mifflin "World\'s Best Boss" Mug',
  description: "Definitely did not buy this for myself",
  price: "16.99",
  store: "nbcstore.com",
  url: "https://www.nbcstore.com/products/the-office-worlds-best-boss-mug",
  imageAsset: "items/worlds-best-boss-mug.jpg",
};

const HOODIE_BLANKET: ShowcaseGift = {
  title: "Oversized Wearable Hoodie Blanket",
  description: "Winter uniform, do not perceive me",
  price: "49.00",
  store: "theoodie.com",
  url: "https://theoodie.com/products/oodie-original",
  imageAsset: "items/wearable-hoodie-blanket.jpg",
};

const AIRPODS: ShowcaseGift = {
  title: "AirPods Pro 3",
  description: "For pretending I can't hear anyone",
  price: "249.00",
  store: "apple.com",
  url: "https://www.apple.com/shop/buy-airpods/airpods-pro-3",
  imageAsset: "items/airpods-pro-3.jpg",
};

const SHOWCASE_ITEM_SETS = {
  mixed: {
    birthday: [
      {
        title: "Owala FreeSip Water Bottle (32 oz)",
        description: "My new emotional support water bottle",
        price: "34.99",
        store: "owalalife.com",
        url: "https://owalalife.com/products/freesip",
        imageAsset: "items/owala-freesip.jpg",
      },
      {
        title: "LEGO Botanicals Bonsai Tree",
        description: "A plant I actually can't kill",
        price: "49.99",
        store: "lego.com",
        url: "https://www.lego.com/en-us/product/bonsai-tree-10281",
        imageAsset: "items/lego-bonsai-tree.jpg",
      },
      BOSS_MUG,
      HOODIE_BLANKET,
      AIRPODS,
    ],
    jamie: [
      {
        title: "Giant Tortilla Burrito Blanket",
        description: "Yes, I want to become a human burrito",
        price: "28.00",
        store: "amazon.com",
        url: "https://www.amazon.com/dp/B07QX3S51F",
        imageAsset: "items/burrito-blanket.jpg",
      },
      {
        title: "Squishy Lying Duck Night Light",
        description: "He looks how I feel on Mondays",
        price: "19.99",
        store: "amazon.com",
        url: "https://www.amazon.com/dp/B0B4W9L3M2",
        imageAsset: "items/duck-night-light.jpg",
      },
    ],
    link: {
      title: "Fujifilm Instax Mini 12 Camera",
      description: "Mint green, plus film if you're feeling generous",
      price: "79.99",
      store: "amazon.com",
      url: "https://amazon.com/dp/B0BVZ7M9Q8",
      imageAsset: "items/fujifilm-instax-mini-12.jpg",
    },
    linkCategory: "Cameras › Instant cameras",
  },
  kitchen: {
    birthday: [
      {
        title: "Baby Nessie Tea Infuser",
        description: "She lives in the mug now",
        price: "19.95",
        store: "ototodesign.com",
        url: "https://ototodesign.com/products/baby-nessie-tea-infuser",
        imageAsset: "items/baby-nessie-tea-infuser.jpg",
      },
      {
        title: "Crabby Clip-On Strainer",
        description: "He guards the pasta",
        price: "26.95",
        store: "ototodesign.com",
        url: "https://ototodesign.com/products/crabby",
        imageAsset: "items/crabby-strainer.jpg",
      },
      {
        title: "The Ravioli Bundle",
        description: "Sadly, none of it is ravioli",
        price: "19.95",
        store: "genuinefred.com",
        url: "https://www.genuinefred.com/products/the-ravioli-bundle",
        imageAsset: "items/ravioli-bundle.jpg",
      },
      BOSS_MUG,
      HOODIE_BLANKET,
    ],
    jamie: [
      {
        title: "Nessie Soup Ladle",
        description: "Proof the monster is real",
        price: "24.95",
        store: "ototodesign.com",
        url: "https://ototodesign.com/products/nessie-standing-ladle",
        imageAsset: "items/nessie-soup-ladle.jpg",
      },
      {
        title: "Red the Crab Spoon Holder",
        description: "Every chef needs a sous-crab",
        price: "19.95",
        store: "ototodesign.com",
        url: "https://ototodesign.com/products/red",
        imageAsset: "items/red-the-crab-spoon-holder.jpg",
      },
    ],
    link: {
      title: "Splatypus Jar Spatula",
      description: "For the last bit of peanut butter",
      price: "19.95",
      store: "ototodesign.com",
      url: "https://ototodesign.com/products/splatypus-jar-scraper-spatula",
      imageAsset: "items/splatypus-jar-spatula.jpg",
    },
    linkCategory: "Kitchen › Cooking tools",
  },
  pets: {
    birthday: [
      {
        title: "Cozy Cat Light",
        description: "The only cat that sleeps at night",
        price: "20.00",
        store: "kikkerland.com",
        url: "https://www.kikkerland.com/products/cozy-cat-light",
        imageAsset: "items/cozy-cat-light.jpg",
      },
      {
        title: "Finger Cats Puppets",
        description: "For very important meetings",
        price: "9.25",
        store: "mcphee.com",
        url: "https://mcphee.com/products/finger-cats",
        imageAsset: "items/finger-cats.jpg",
      },
      {
        title: "Chaos Cats Figures",
        description: "An accurate portrait of mine",
        price: "15.00",
        store: "mcphee.com",
        url: "https://mcphee.com/products/chaos-cats",
        imageAsset: "items/chaos-cats.jpg",
      },
      HOODIE_BLANKET,
      AIRPODS,
    ],
    jamie: [
      {
        title: "Cat DJ Record Scratcher",
        description: "It's for my cat. He has gigs.",
        price: "15.00",
        store: "kikkerland.com",
        url: "https://www.kikkerland.com/products/kiko-record-scratcher",
        imageAsset: "items/cat-dj-record-scratcher.jpg",
      },
      {
        title: "Emergency Cat Button",
        description: "For when the real one ignores me",
        price: "13.75",
        store: "mcphee.com",
        url: "https://mcphee.com/products/emergency-cat",
        imageAsset: "items/emergency-cat-button.jpg",
      },
    ],
    link: {
      title: "Plufl Human Dog Bed",
      description: "The dog has one. Why don't I?",
      price: "299.00",
      store: "weareplufl.com",
      url: "https://weareplufl.com/products/plufl-the-dog-bed-for-humans",
      imageAsset: "items/plufl-human-dog-bed.jpg",
    },
    linkCategory: "Pets › Dog beds",
  },
  office: {
    birthday: [
      {
        title: "What to Get Done Pad",
        description: "So I can have a drink",
        price: "10.00",
        store: "knockknockstuff.com",
        url: "https://knockknockstuff.com/products/what-to-get-done-so-i-can-have-a-drink-pad-pastel-version",
        imageAsset: "items/what-to-get-done-pad.jpg",
      },
      {
        title: "Desktop Dunks Mini Hoop",
        description: "This meeting could be a layup",
        price: "12.50",
        store: "kikkerland.com",
        url: "https://www.kikkerland.com/products/desktop-dunks",
        imageAsset: "items/desktop-dunks.jpg",
      },
      BOSS_MUG,
      {
        title: "5 Days a Week Mousepad",
        description: "Four would also be fine",
        price: "12.00",
        store: "knockknockstuff.com",
        url: "https://knockknockstuff.com/products/5-days-a-week-paper-mousepad",
        imageAsset: "items/five-days-a-week-mousepad.jpg",
      },
      AIRPODS,
    ],
    jamie: [
      {
        title: "Emergency Goat Button",
        description: "It screams so I don't have to",
        price: "13.75",
        store: "mcphee.com",
        url: "https://mcphee.com/products/emergency-goat",
        imageAsset: "items/emergency-goat-button.jpg",
      },
      {
        title: "Desktop Golf",
        description: "I'm on a call. Sort of.",
        price: "22.50",
        store: "kikkerland.com",
        url: "https://www.kikkerland.com/products/desktop-golf",
        imageAsset: "items/desktop-golf.jpg",
      },
    ],
    link: {
      title: "Ember Mug 3",
      description: "My coffee dies in every meeting",
      price: "99.99",
      store: "ember.com",
      url: "https://ember.com/products/ember-mug-3",
      imageAsset: "items/ember-mug-3.jpg",
    },
    linkCategory: "Kitchen › Heated mugs",
  },
} as const satisfies Record<string, ShowcaseItemSet>;

function isItemSetName(name: string): name is keyof typeof SHOWCASE_ITEM_SETS {
  return Object.hasOwn(SHOWCASE_ITEM_SETS, name);
}

/** A misspelled name throws, because a take recorded with the wrong gifts looks fine. */
export function showcaseItemSet(name: string): ShowcaseItemSet {
  if (!isItemSetName(name)) {
    throw new Error(
      `Unknown showcase item set "${name}". Use one of: ${Object.keys(SHOWCASE_ITEM_SETS).join(", ")}`,
    );
  }
  return SHOWCASE_ITEM_SETS[name];
}

const requested = process.env.EXPO_PUBLIC_SHOWCASE_ITEM_SET || "mixed";

// The normal app loads this file too, so there a bad name must not stop it from starting.
export const SHOWCASE_ITEM_SET =
  process.env.EXPO_PUBLIC_SHOWCASE === "1" || isItemSetName(requested)
    ? showcaseItemSet(requested)
    : SHOWCASE_ITEM_SETS.mixed;
