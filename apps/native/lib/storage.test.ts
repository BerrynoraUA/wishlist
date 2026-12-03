import { beforeEach, describe, expect, it, vi } from "vitest";
import { removeOwnedStorageImage } from "./storage";

const { remove } = vi.hoisted(() => ({ remove: vi.fn() }));
vi.mock("@wishlist/backend/supabase/native", () => ({
  supabase: { storage: { from: () => ({ remove }) } },
}));
vi.mock("react-native-mmkv", () => ({ createMMKV: vi.fn() }));
vi.mock("@/lib/debug-log", () => ({ debugError: vi.fn() }));
vi.mock("@/lib/storage-url", () => ({ getSupabaseStoragePath: () => "owner/old.jpg" }));

beforeEach(() => {
  vi.clearAllMocks();
});

// Callers run this after a save already succeeded, so a cleanup failure must not reject.
describe("removeOwnedStorageImage", () => {
  it("resolves when storage reports an error", async () => {
    remove.mockResolvedValue({ error: new Error("Object not found") });
    await expect(removeOwnedStorageImage("item-images", "url")).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledWith(["owner/old.jpg"]);
  });

  it("resolves when the request itself fails", async () => {
    remove.mockRejectedValue(new Error("Network unavailable"));
    await expect(removeOwnedStorageImage("item-images", "url")).resolves.toBeUndefined();
  });
});
