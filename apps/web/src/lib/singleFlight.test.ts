import { describe, expect, it } from "vitest";
import { isRunning, singleFlight } from "./singleFlight";

function gate<T>() {
  let open!: (value: T) => void;
  let fail!: (err: unknown) => void;
  const promise = new Promise<T>((resolve, reject) => {
    open = resolve;
    fail = reject;
  });
  return { promise, open, fail };
}

describe("singleFlight", () => {
  it("a second call while the first is running gets the same run, not a new one", async () => {
    let runs = 0;
    const g = gate<string>();
    const run = () => {
      runs++;
      return g.promise;
    };
    const first = singleFlight("backup", run);
    const second = singleFlight("backup", run);
    expect(runs).toBe(1);
    expect(second).toBe(first);
    expect(isRunning("backup")).toBe(true);
    g.open("done");
    await expect(first).resolves.toBe("done");
    expect(isRunning("backup")).toBe(false);
  });

  it("once the run finished, the next call starts a new one", async () => {
    let runs = 0;
    await singleFlight("upload", async () => ++runs);
    await singleFlight("upload", async () => ++runs);
    expect(runs).toBe(2);
  });

  it("a failed run frees the key so the next attempt can run", async () => {
    const g = gate<string>();
    const failing = singleFlight("drive", () => g.promise);
    g.fail(new Error("no network"));
    await expect(failing).rejects.toThrow("no network");
    expect(isRunning("drive")).toBe(false);
    await expect(singleFlight("drive", async () => "ok")).resolves.toBe("ok");
  });

  it("a synchronous throw inside the run is a rejection, not a crash, and frees the key", async () => {
    const broken = singleFlight("sync", () => {
      throw new Error("bad");
    });
    await expect(broken).rejects.toThrow("bad");
    expect(isRunning("sync")).toBe(false);
  });

  it("different keys do not block each other", async () => {
    const a = gate<number>();
    const first = singleFlight("a", () => a.promise);
    await expect(singleFlight("b", async () => 2)).resolves.toBe(2);
    expect(isRunning("a")).toBe(true);
    a.open(1);
    await expect(first).resolves.toBe(1);
  });
});
