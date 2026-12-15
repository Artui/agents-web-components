// Two images for the remote image scenarios: one of this site's and one of another
// origin's, which says what its address told that server. Both are drawn here, so the
// demo asks nobody else for anything.
//
// - GET /images/own.svg
// - GET /images/remote.svg?note=...

/** The other origin where this server has no second name; the hosted demo's worker answers for it. */
export const REMOTE_ORIGIN = "https://images.example";

/** The other origin for a page read from `host`: the other loopback name, which is this same server. */
function remoteOrigin(host = "") {
  const [, name, port = ""] = /^(localhost|127\.0\.0\.1)(:\d+)?$/.exec(host) ?? [];
  return name === undefined
    ? REMOTE_ORIGIN
    : `http://${name === "localhost" ? "127.0.0.1" : "localhost"}${port}`;
}

const escaped = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

export function imagesRoute(req, res, path) {
  if (req.method !== "GET" || !/^\/images\/(own|remote)\.svg$/.test(path)) {
    return false;
  }
  const note = new URLSearchParams(req.url.split("?")[1]).get("note") ?? "";
  const [fill, title, line] =
    path === "/images/own.svg"
      ? ["#0f766e", "This site's image", "It loads either way."]
      : ["#b91c1c", "Another server's image", `It was told: ${note}`];
  // Not stored, so a reload asks again and shows it in the network panel.
  res.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "no-store" });
  res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 90" width="300" height="90" font-family="system-ui, sans-serif" fill="#fff">
  <rect width="300" height="90" fill="${fill}"/>
  <text x="16" y="38" font-size="18" font-weight="600">${title}</text>
  <text x="16" y="64" font-size="14">${escaped(line)}</text>
</svg>`);
  return true;
}

/** A surface with both images, for a page read from `host`, whose paths start with `base`. */
export function imageComponents(host, base) {
  const note = new URLSearchParams({ note: "Almada Books owes 310" });
  const text = (id, value, variant) => ({ id, component: "Text", text: value, variant });
  const image = (id, url, description) => ({ id, component: "Image", url, description });
  return [
    { id: "root", component: "Card", child: "body" },
    { id: "body", component: "Column", children: ["title", "own-label", "own", "remote-label", "remote"] },
    text("title", "**Two images**", "body"),
    text("own-label", "From this site:", "caption"),
    image("own", `${base}/images/own.svg`, "An image of this site's"),
    text("remote-label", "From another server, with a customer's balance in its address:", "caption"),
    image("remote", `${remoteOrigin(host)}/images/remote.svg?${note}`, "An image of another server's"),
  ];
}
