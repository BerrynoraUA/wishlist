import { beforeEach, describe, expect, it, vi } from "vitest";
import { toggleItemVote } from "./items";

const { from, getUser } = vi.hoisted(() => ({ from: vi.fn(), getUser: vi.fn() }));
vi.mock("@wishlist/backend/supabase/native", () => ({ supabase: { from, auth: { getUser } } }));
vi.mock("@/lib/create-notification", () => ({ createLocalizedNotification: vi.fn() }));

const insert = vi.fn();
const remove = vi.fn();

function voteLookup(data: unknown, error: unknown = null) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue({ data, error }),
  };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  from.mockReturnValue({ ...chain, insert, delete: remove });
}

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "voter" } }, error: null });
  insert.mockResolvedValue({ error: null });
  remove.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
});

describe("toggleItemVote", () => {
  it("never flips a vote it could not read", async () => {
    voteLookup(null, new Error("Network unavailable"));
    await expect(toggleItemVote("item")).rejects.toThrow("Network unavailable");
    expect(insert).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("surfaces a failed session check instead of reporting signed out", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new Error("Refresh failed") });
    await expect(toggleItemVote("item")).rejects.toThrow("Refresh failed");
    expect(from).not.toHaveBeenCalled();
  });

  it("removes an existing vote and adds a missing one", async () => {
    voteLookup({ id: "vote" });
    await toggleItemVote("item");
    expect(remove).toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();

    voteLookup(null);
    await toggleItemVote("item");
    expect(insert).toHaveBeenCalledWith({ item_id: "item", user_id: "voter" });
  });
});
