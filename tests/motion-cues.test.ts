import { describe, expect, it } from "vitest";
import { newArrivals, nextArrivalState, nextEdgeState, shakePhase } from "../src/use-motion-cues";

describe("newArrivals", () => {
  it("returns only the ids that were not seen before", () => {
    const known = new Set(["a", "b"]);

    expect(newArrivals(known, ["a", "b", "c"])).toEqual(["c"]);
  });

  it("returns nothing when every id was already seen", () => {
    expect(newArrivals(new Set(["a", "b"]), ["b", "a"])).toEqual([]);
  });

  it("keeps the order of the list and never repeats an id", () => {
    expect(newArrivals(new Set(), ["x", "y", "x", "z"])).toEqual(["x", "y", "z"]);
  });

  it("ignores ids that left the list", () => {
    expect(newArrivals(new Set(["a", "gone"]), ["a"])).toEqual([]);
  });

  it("does not change the set it receives", () => {
    const known = new Set(["a"]);

    newArrivals(known, ["a", "b"]);

    expect([...known]).toEqual(["a"]);
  });
});

describe("nextArrivalState", () => {
  const seeded = (ids: string[]) => ({ known: new Set(ids), arrived: new Set<string>() });

  it("does nothing when the screen opens with the items already there", () => {
    expect(nextArrivalState(seeded(["a", "b"]), ["a", "b"])).toBeNull();
  });

  it("marks an item that shows up after the first display", () => {
    const next = nextArrivalState(seeded(["a"]), ["a", "b"]);

    expect([...(next?.arrived ?? [])]).toEqual(["b"]);
    expect([...(next?.known ?? [])]).toEqual(["a", "b"]);
  });

  it("stops marking an item that left the list", () => {
    const afterArrival = nextArrivalState(seeded(["a"]), ["a", "b"]);
    const afterRemoval = nextArrivalState(afterArrival!, ["a"]);

    expect([...(afterRemoval?.arrived ?? ["still-there"])]).toEqual([]);
  });

  it("does not stamp again when an item that arrived comes back after leaving", () => {
    const afterArrival = nextArrivalState(seeded(["a"]), ["a", "b"])!;
    const afterRemoval = nextArrivalState(afterArrival, ["a"])!;

    expect(nextArrivalState(afterRemoval, ["a", "b"])).toBeNull();
  });

  it("does not stamp an item that was there when the screen opened and comes back", () => {
    const afterRemoval = nextArrivalState(seeded(["a", "b"]), ["a"]);

    expect(afterRemoval).toBeNull();
    expect(nextArrivalState(seeded(["a", "b"]), ["a", "b"])).toBeNull();
  });

  it("does not change the state it receives", () => {
    const state = seeded(["a"]);

    nextArrivalState(state, ["a", "b"]);

    expect([...state.known]).toEqual(["a"]);
    expect([...state.arrived]).toEqual([]);
  });
});

describe("nextEdgeState", () => {
  it("does nothing while the value does not change", () => {
    expect(nextEdgeState({ previous: false, fired: false }, false)).toBeNull();
    expect(nextEdgeState({ previous: true, fired: false }, true)).toBeNull();
  });

  it("fires when the value goes from false to true", () => {
    expect(nextEdgeState({ previous: false, fired: false }, true)).toEqual({ previous: true, fired: true });
  });

  it("never fires when the value was already true on the first display", () => {
    expect(nextEdgeState({ previous: true, fired: false }, true)).toBeNull();
  });

  it("keeps the mark after the value drops, so a dip and return does not stamp twice", () => {
    const fired = nextEdgeState({ previous: false, fired: false }, true)!;
    const dipped = nextEdgeState(fired, false)!;

    expect(dipped).toEqual({ previous: false, fired: true });
    expect(nextEdgeState(dipped, true)).toEqual({ previous: true, fired: true });
  });

  it("does not fire when the value only goes from true to false", () => {
    expect(nextEdgeState({ previous: true, fired: false }, false)).toEqual({ previous: false, fired: false });
  });
});

describe("shakePhase", () => {
  it("is absent until the first failure, so nothing shakes on open", () => {
    expect(shakePhase(0)).toBeUndefined();
  });

  it("alternates on every failure so the animation name changes and restarts", () => {
    expect(shakePhase(1)).toBe("1");
    expect(shakePhase(2)).toBe("0");
    expect(shakePhase(3)).toBe("1");
    expect(shakePhase(4)).toBe("0");
  });
});
