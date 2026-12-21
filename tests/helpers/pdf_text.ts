import { inflateSync } from "node:zlib";

/** One run of text on a printed page and the colour it is painted in, each channel 0 to 1. */
export interface PdfRun {
  readonly text: string;
  readonly color: readonly number[];
}

/**
 * The text on each page of a PDF that Chromium wrote, in the order it paints it.
 *
 * It reads what Chromium's writer (Skia) writes and no more: whole objects in
 * the file, content and character maps deflated, glyphs in hexadecimal.
 */
export function pdfText(pdf: Uint8Array): PdfRun[][] {
  const file = Buffer.from(pdf).toString("latin1");
  const objects = new Map<string, string>();
  for (const [, id, body] of file.matchAll(/(?:^|\n)(\d+) 0 obj\n([\s\S]*?)\nendobj/g)) {
    objects.set(id as string, body as string);
  }
  const object = (id: string | undefined): string => objects.get(id ?? "") ?? "";
  const stream = (id: string | undefined): string => {
    const body = object(id);
    const from = body.indexOf("stream\n") + "stream\n".length;
    const length = Number(/\/Length (\d+)/.exec(body)?.[1]);
    return inflateSync(Buffer.from(body.slice(from, from + length), "latin1")).toString("latin1");
  };
  const ids = (list: string | undefined): string[] =>
    [...(list ?? "").matchAll(/(\d+) 0 R/g)].map(([, id]) => id as string);
  const pagesUnder = (id: string): string[] => {
    const kids = /\/Kids \[([^\]]*)\]/.exec(object(id))?.[1];
    return kids === undefined ? [id] : ids(kids).flatMap(pagesUnder);
  };
  const root = [...objects].find(
    ([, body]) => body.includes("/Type /Pages") && !body.includes("/Parent"),
  );
  return pagesUnder(root?.[0] ?? "").map((id) => {
    const page = object(id);
    const fonts = new Map(
      [...page.matchAll(/\/(F\d+) (\d+) 0 R/g)].map(([, name, font]) => [
        name as string,
        characters(stream(/\/ToUnicode (\d+)/.exec(object(font))?.[1])),
      ]),
    );
    return runs(stream(/\/Contents (\d+)/.exec(page)?.[1]), fonts);
  });
}

function runs(content: string, fonts: ReadonlyMap<string, ReadonlyMap<number, string>>): PdfRun[] {
  const found: PdfRun[] = [];
  const saved: number[][] = [];
  let color: number[] = [0, 0, 0];
  let font: ReadonlyMap<number, string> | undefined;
  let text = "";
  const step =
    /\/(F\d+) \S+ Tf|<([0-9A-F]*)> Tj|([\d.]+) ([\d.]+) ([\d.]+) rg|(?:^|\s)(q|Q|BT|ET)(?=\s)/g;
  for (const [, name, glyphs, red, green, blue, operator] of content.matchAll(step)) {
    if (name !== undefined) {
      font = fonts.get(name);
    } else if (glyphs !== undefined) {
      for (const glyph of glyphs.match(/.{4}/g) ?? []) {
        text += font?.get(Number.parseInt(glyph, 16)) ?? "\uFFFD";
      }
    } else if (red !== undefined) {
      color = [red, green, blue].map(Number);
    } else if (operator === "q") {
      saved.push(color);
    } else if (operator === "Q") {
      color = saved.pop() ?? color;
    } else if (operator === "BT") {
      text = "";
    } else {
      found.push({ text, color });
    }
  }
  return found;
}

/** What each glyph of a font stands for, from its ToUnicode map. */
function characters(map: string): Map<number, string> {
  const found = new Map<number, string>();
  const hex = (digits: string | undefined): number => Number.parseInt(digits ?? "", 16);
  for (const [, block] of map.matchAll(/beginbfchar\n([\s\S]*?)endbfchar/g)) {
    for (const [, glyph, to] of (block ?? "").matchAll(/<(\w+)> <(\w+)>/g)) {
      const units = (to ?? "").match(/.{4}/g) ?? [];
      found.set(hex(glyph), String.fromCharCode(...units.map(hex)));
    }
  }
  for (const [, block] of map.matchAll(/beginbfrange\n([\s\S]*?)endbfrange/g)) {
    for (const [, first, last, to] of (block ?? "").matchAll(/<(\w+)> <(\w+)> <(\w+)>/g)) {
      for (let glyph = hex(first); glyph <= hex(last); glyph += 1) {
        found.set(glyph, String.fromCharCode(hex(to) + glyph - hex(first)));
      }
    }
  }
  return found;
}
