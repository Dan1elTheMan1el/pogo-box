// The collection hall: every collection whose owner put it here, from the app's Worker (/v1/hall).
// Titles are written by users, so they only ever go in as text.
import { $, el, number } from "../c/dom.js";
import { API, img, loadIcons, pokemonIcon } from "../c/icons.js";

const SORTS = [
  ["Newest", (a, b) => b.u - a.u],
  ["Biggest", (a, b) => b.n - a.n],
  ["Most shiny", (a, b) => b.s - a.s],
  ["Most hundos", (a, b) => b.w - a.w],
];
const PAGE = 48;
let all = [], sort = 0, showing = PAGE;

const ago = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
function when(ms) {
  const min = Math.max(0, (Date.now() - ms) / 60_000);
  for (const [size, unit] of [[525_600, "year"], [43_800, "month"], [1440, "day"], [60, "hour"], [1, "minute"]]) if (min >= size) return ago.format(-Math.floor(min / size), unit);
  return "just now";
}

function card(c) {
  const [first, ...rest] = [`${number.format(c.n)} Pokémon`, c.s ? `${number.format(c.s)} shiny` : null, c.w ? `${number.format(c.w)} hundo${c.w === 1 ? "" : "s"}` : null].filter(Boolean);
  return el("li", {}, el("a", { href: `../c/?id=${encodeURIComponent(c.id)}` },
    el("div", { class: "shelf", "aria-hidden": "true" }, c.p.map(([d, f, co, g, a, s]) => { const i = img(pokemonIcon({ d, f, c: co, g, a, s }), ""); if (i) i.loading = "lazy"; return i; })),
    el("div", { class: "info" }, el("h2", { text: c.t || "Pokémon collection" }), el("p", { text: [first, ...rest].join(", ") }), el("p", { text: `Updated ${when(c.u)}` }))));
}

function show() {
  const q = $("q").value.trim().toLowerCase();
  const found = all.filter((c) => c.t.toLowerCase().includes(q)).sort(SORTS[sort][1]);
  $("count").textContent = q ? `${number.format(found.length)} of ${number.format(all.length)} collections` : `${number.format(all.length)} collection${all.length === 1 ? "" : "s"}`;
  $("list").replaceChildren(...found.slice(0, showing).map(card));
  $("more").hidden = found.length <= showing;
  [...$("sorts").children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === sort)));
  message(found.length ? null : ["No titles match", "Try fewer letters."]);
}

function message(text, action) {
  $("empty").hidden = !text;
  $("empty").replaceChildren(...(text ? [el("h2", { text: text[0] }), el("p", { text: text[1] }), action ? el("button", { class: "more", type: "button", text: action[0], onclick: action[1] }) : ""] : []));
}

async function start() {
  message(null);
  $("count").hidden = false; $("count").textContent = "Loading collections…";
  const icons = loadIcons();
  try {
    const r = await fetch(`${API}/v1/hall`);
    if (!r.ok) throw new Error(String(r.status));
    all = (await r.json()).list;
  } catch {
    $("count").hidden = true;
    return message(["Couldn’t load the hall", "Check your connection and try again."], ["Try again", start]);
  }
  await icons;
  if (!all.length) { $("count").hidden = true; return message(["Nobody’s here yet", "Share your collection from the app, turn on “Share to collection hall”, and yours will be the first."]); }
  $("find").hidden = false;
  show();
}

$("sorts").append(...SORTS.map(([label], i) => el("button", { type: "button", text: label, onclick: () => { sort = i; showing = PAGE; show(); } })));
$("q").addEventListener("input", () => { showing = PAGE; show(); });
$("more").addEventListener("click", () => { showing += PAGE; show(); });
start();
