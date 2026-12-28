/**
 * How readable what an element draws is, read in a real engine: its ink against its own ground, each
 * with every fill and every opacity between the element and the page.
 */

type Rgb = readonly [number, number, number];

/** Any CSS colour as sRGB bytes and an alpha, by painting it. */
function paint(colour: string): readonly [Rgb, number] {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d") as CanvasRenderingContext2D;
  context.fillStyle = colour;
  context.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
  return [[r, g, b], a / 255];
}

/** Any CSS colour as sRGB bytes with its alpha, so that a mix and a hex can be compared. */
export function bytes(colour: string): readonly number[] {
  const [rgb, alpha] = paint(colour);
  return [...rgb, Math.round(alpha * 255)];
}

function mix(top: Rgb, under: Rgb, share: number): Rgb {
  return top.map((value, i) => value * share + (under[i] as number) * (1 - share)) as never;
}

function luminance(rgb: Rgb): number {
  const [r = 0, g = 0, b = 0] = rgb.map((channel) => {
    const part = channel / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG ratio of what `el` draws in its text colour, or of the colour `property` holds. */
export function inkContrast(el: Element, property = "color", pseudo?: string): number {
  const chain: Element[] = [];
  for (let node: Node | null = el; node !== null; ) {
    if (node instanceof Element) {
      chain.unshift(node);
    }
    node = node instanceof ShadowRoot ? node.host : node.parentNode;
  }
  const [ink, inkAlpha] = paint(getComputedStyle(el, pseudo).getPropertyValue(property));
  const draw = (at: number, under: Rgb): readonly [ground: Rgb, text: Rgb] => {
    const node = chain[at];
    if (node === undefined) {
      return [under, mix(ink, under, inkAlpha)];
    }
    const { backgroundColor, opacity } = getComputedStyle(node);
    const own = property === "background-color" && node === el;
    const [fill, alpha] = own ? [under, 0] : paint(backgroundColor);
    const [ground, text] = draw(at + 1, mix(fill, under, alpha));
    return [mix(ground, under, Number(opacity)), mix(text, under, Number(opacity))];
  };
  const [ground, text] = draw(0, [255, 255, 255]).map(luminance) as [number, number];
  return (Math.max(ground, text) + 0.05) / (Math.min(ground, text) + 0.05);
}
