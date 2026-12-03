import { describe, expect, it } from "vitest";
import { getItemReservationState, getSalePercentOff, hasInvalidOptionalPrice } from "./items";

describe("item domain helpers", () => {
  it("only returns meaningful sale percentages", () => {
    expect(getSalePercentOff("100", "75")).toBe(25);
    expect(getSalePercentOff("100", "110")).toBeNull();
    expect(getSalePercentOff("100", "75", false)).toBeNull();
  });

  it("prevents another user from replacing an existing reservation", () => {
    expect(
      getItemReservationState({
        status: 1,
        reservedBy: "other-user",
        currentUserId: "current-user",
      }),
    ).toMatchObject({
      isReserved: true,
      reservedByMe: false,
      canToggleReservation: false,
      canToggleBought: false,
    });
  });

  it("lets the owner reserve an item nobody has taken", () => {
    expect(
      getItemReservationState({
        status: 0,
        reservedBy: null,
        currentUserId: "owner",
      }),
    ).toMatchObject({
      canToggleReservation: true,
      canToggleBought: true,
    });
  });
});

describe("hasInvalidOptionalPrice", () => {
  it.each([
    "",
    "  ",
    "0",
    "199",
    "19.99",
    "19,99",
    " 1200 ",
    "1,299.00",
    "1000000000",
    "19.",
    ".5",
    "1.12345",
  ])("accepts %j", (value) => {
    expect(hasInvalidOptionalPrice(value)).toBe(false);
  });

  it.each(["-50", "abc", "12abc", "1e5", "1,29.00", ".", "Infinity"])("rejects %j", (value) => {
    expect(hasInvalidOptionalPrice(value)).toBe(true);
  });
});

describe("owner reservation spoilers", () => {
  const owner = "owner";
  const hidden = (status: number, reservedBy: string | null) =>
    getItemReservationState({
      status,
      reservedBy,
      currentUserId: owner,
      hideOthersReservation: true,
    });

  it("looks the same to the owner whether or not a friend reserved or bought it", () => {
    const free = hidden(0, null);
    expect(free).toMatchObject({ canToggleReservation: false, canToggleBought: false });
    expect(hidden(1, "friend")).toEqual(free);
    expect(hidden(2, "friend")).toEqual(free);
    expect(hidden(2, null)).toEqual(free);
  });

  it("still shows the owner their own reservation", () => {
    expect(hidden(1, owner)).toMatchObject({
      isReserved: true,
      reservedByMe: true,
      canToggleReservation: true,
      canToggleBought: true,
    });
  });
});
