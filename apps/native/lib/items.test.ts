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
  it.each(["", "  ", "0", "199", "19.99", "19,99", " 1200 "])("accepts %j", (value) => {
    expect(hasInvalidOptionalPrice(value)).toBe(false);
  });

  it.each(["-50", "abc", "12abc", "1e5", "1,299.00", "1000000000", "19.", "Infinity"])(
    "rejects %j",
    (value) => {
      expect(hasInvalidOptionalPrice(value)).toBe(true);
    },
  );
});
