// The page's own `lang`, which the package reads its dates and numbers by. Each select of
// the class "page-lang" writes the choice for this tab and reloads, since what is drawn
// already keeps the language it was drawn in.
const KEY = "demo:page-lang";
const LANGS = [
  ["", "en (this page's)"],
  ["de", "de"],
  ["fr", "fr"],
  ["ar", "ar"],
  ["de_DE", "de_DE (no language tag: the browser's)"],
];

const chosen = sessionStorage.getItem(KEY) ?? "";
if (chosen !== "") {
  document.documentElement.lang = chosen;
}

export function bindPageLang(signal) {
  for (const select of document.querySelectorAll("select.page-lang")) {
    select.replaceChildren(...LANGS.map(([value, label]) => new Option(label, value, false, value === chosen)));
    select.addEventListener("change", () => {
      sessionStorage.setItem(KEY, select.value);
      location.reload();
    }, { signal });
  }
}
