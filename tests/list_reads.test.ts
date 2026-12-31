import { describe, expect, it, vi } from "vitest";
import { ListReads } from "../src/core/list_reads.js";

function reads() {
  const answers: ((value: string) => void)[] = [];
  const ask = vi.fn(() => new Promise<string>((resolve) => answers.push(resolve)));
  const taken: string[] = [];
  return { answers, ask, taken, list: new ListReads(ask, (answer) => taken.push(answer)) };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve();
  }
}

describe("ListReads", () => {
  it("takes the newest answer alone, and an overtaken read settles with it", async () => {
    const { answers, taken, list } = reads();
    const settled: string[] = [];
    void list.read().then(() => settled.push("first"));
    void list.read().then(() => settled.push("second"));
    answers[0]?.("old");
    await flush();
    expect(taken).toEqual([]);
    expect(settled).toEqual([]);
    answers[1]?.("new");
    await flush();
    expect(taken).toEqual(["new"]);
    expect([...settled].sort()).toEqual(["first", "second"]);
  });

  it("settles an overtaken read that answers last", async () => {
    const { answers, taken, list } = reads();
    const first = list.read();
    const second = list.read();
    answers[1]?.("new");
    await second;
    answers[0]?.("old");
    await first;
    expect(taken).toEqual(["new"]);
  });

  it("reads again for a write only while a read is out", async () => {
    const { answers, ask, taken, list } = reads();
    list.written();
    expect(ask).not.toHaveBeenCalled();
    void list.read();
    list.written();
    expect(ask).toHaveBeenCalledTimes(2);
    answers[0]?.("before the write");
    answers[1]?.("after it");
    await flush();
    expect(taken).toEqual(["after it"]);
    list.written();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("takes nothing after a drop, and still settles", async () => {
    const { answers, taken, list } = reads();
    const read = list.read();
    list.drop();
    answers[0]?.("late");
    await read;
    expect(taken).toEqual([]);
  });
});
