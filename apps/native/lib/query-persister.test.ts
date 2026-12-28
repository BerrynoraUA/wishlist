import { QueryClient, hydrate } from "@tanstack/react-query";
import { persistQueryClientSubscribe } from "@tanstack/react-query-persist-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shouldPersistMutation } from "./offline-mutations";
import { queryCachePersister, saveQueryCache } from "./query-persister";
import { WRITE_QUEUE_KEY, registerWriteQueue } from "./write-queue";

const { disk, app } = vi.hoisted(() => ({
  disk: new Map<string, string>(),
  app: { currentState: "active", onChange: (_state: string) => {} },
}));
vi.mock("react-native", () => ({
  AppState: {
    get currentState() {
      return app.currentState;
    },
    addEventListener: (_event: string, listener: (state: string) => void) => {
      app.onChange = listener;
    },
  },
}));
vi.mock("react-native-mmkv", () => ({
  createMMKV: () => ({
    getString: (key: string) => disk.get(key),
    set: (key: string, value: string) => disk.set(key, value),
    remove: (key: string) => disk.delete(key),
  }),
}));

function savingClient() {
  const client = new QueryClient();
  persistQueryClientSubscribe({
    queryClient: client,
    persister: queryCachePersister,
    dehydrateOptions: { shouldDehydrateMutation: shouldPersistMutation },
  });
  return client;
}

const savedData = () => [...disk.values()].join();

afterEach(() => {
  void queryCachePersister.removeClient();
  vi.useRealTimers();
});

describe("offline disk persistence", () => {
  it("writes immediately and restores in-flight writes as resumable after a process restart", async () => {
    const original = new QueryClient();
    registerWriteQueue(original, () => new Promise(() => {}));
    const mutation = original.getMutationCache().build(original, { mutationKey: WRITE_QUEUE_KEY });
    void mutation.execute({
      id: "stable",
      userId: "me",
      entity: "wishlist",
      action: "create",
      payload: { title: "Saved" },
      local: { id: "stable" },
    });
    original.setQueryData(["wishlists", "my", "me"], {
      pages: [[{ id: "stable" }]],
      pageParams: [0],
    });
    await saveQueryCache(original);
    expect(disk.size).toBe(1);
    const saved = await queryCachePersister.restoreClient();
    const restored = new QueryClient();
    hydrate(restored, saved!.clientState);
    expect(restored.getMutationCache().getAll()[0].state).toMatchObject({
      status: "pending",
      isPaused: true,
      variables: { id: "stable" },
    });
    expect(restored.getQueryData(["wishlists", "my", "me"])).toMatchObject({
      pages: [[{ id: "stable" }]],
    });
    original.clear();
    restored.clear();
  });

  it("saves a burst of fetched data once, with the newest data", async () => {
    vi.useFakeTimers();
    const write = vi.spyOn(disk, "set");
    const client = savingClient();
    for (let page = 1; page <= 50; page += 1) client.setQueryData(["items", page], `page-${page}`);
    await vi.advanceTimersByTimeAsync(2000);
    expect(write).toHaveBeenCalledTimes(1);
    expect(savedData()).toContain("page-50");
    write.mockRestore();
    client.clear();
  });

  it("saves fetched data before the app is suspended", async () => {
    vi.useFakeTimers();
    const client = savingClient();
    client.setQueryData(["items"], "fresh");
    await vi.advanceTimersByTimeAsync(10);
    expect(savedData()).not.toContain("fresh");
    app.onChange("background");
    expect(savedData()).toContain("fresh");
    client.clear();
  });

  it("saves a queued write at once, and its removal once sent", async () => {
    vi.useFakeTimers();
    const client = savingClient();
    let finish = () => {};
    registerWriteQueue(client, () => new Promise<void>((resolve) => (finish = resolve)));
    const mutation = client.getMutationCache().build(client, { mutationKey: WRITE_QUEUE_KEY });
    void mutation.execute({
      id: "queued",
      userId: "me",
      entity: "wishlist",
      action: "create",
      payload: { title: "Saved" },
      local: { id: "queued" },
    });
    await vi.advanceTimersByTimeAsync(10);
    expect(savedData()).toContain('"mutationKey"');
    finish();
    await vi.advanceTimersByTimeAsync(10);
    expect(savedData()).not.toContain('"mutationKey"');
    client.clear();
  });
});
