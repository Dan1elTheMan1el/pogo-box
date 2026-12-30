// Shows a wishlist: one that's written in its own address (/w/#...), or one the app keeps on its server (/w/?id=...).
// Titles and notes are written by users, so they only ever go in as text.
import { $, el } from "../c/dom.js";
import { API, first, img, loadIcons, sticker } from "../c/icons.js";
import { BACKGROUND, KINDS, describe, open, read } from "./list.js";

const POKEDEX = "https://raw.githubusercontent.com/Dan1elTheMan1el/pogo-scanner/data/pokedex.json";
const mark = (name) => el("img", { src: `../c/marks/${name}.svg`, alt: "" });

function card(w, dex) {
  const [name, sub] = describe(w, dex), kind = KINDS[w.k];
  const tags = [w.s ? el("span", { class: "tag" }, mark("shiny"), "Shiny") : null, kind ? el("span", { class: "tag strong" }, kind[1] ? mark(kind[1]) : null, kind[0]) : null].filter(Boolean);
  return el("li", {},
    el("div", { class: "pic", "aria-hidden": "true" }, w.b ? img(first("background", String(w.b)), "back") : null,
      w.k === BACKGROUND ? null : sticker({ d: w.d, f: w.f, c: w.c, e: w.e, s: w.s, a: w.k === 5 ? 1 : w.k === 6 ? 2 : 0, max: w.k === 9 ? 2 : 0 })),
    el("h2", { text: name }), sub ? el("p", { class: "sub", text: sub }) : null, tags.length ? el("div", { class: "tags" }, tags) : null, w.note ? el("p", { class: "note", text: w.note }) : null);
}

function message(title, text) {
  $("count").textContent = "";
  $("list").replaceChildren();
  $("empty").hidden = false;
  $("empty").replaceChildren(el("h2", { text: title }), el("p", { text }));
}

async function show() {
  $("empty").hidden = true;
  const id = new URLSearchParams(location.search).get("id");
  if (!id && location.hash.length < 2) return message("No wishlist here", "Open the whole link you were sent.");
  let list;
  if (id) {
    const r = await fetch(`${API}/v1/share/${encodeURIComponent(id)}/data`).catch(() => null);
    if (!r) return message("Couldn’t load the wishlist", "Check your connection and try again.");
    if (!r.ok) return message("This wishlist is gone", "Whoever shared it may have deleted the link.");
    try { list = read(await r.json()); } catch { return message("Couldn’t read this wishlist", "Ask for it to be shared again."); }
    $("kept").textContent = "Whoever shared this list can update it, so open the link again to see the latest.";
  } else {
    try { list = await open(location.hash); }
    catch { return message("This link is incomplete", "Part of it seems to be missing. Ask for it to be sent again, or copy all of it."); }
  }
  $("title").textContent = document.title = list.title;
  const [dex] = await Promise.all([fetch(POKEDEX).then((r) => (r.ok ? r.json() : null)).catch(() => null), loadIcons()]);
  $("count").textContent = `Looking for ${list.items.length} Pokémon`;
  $("list").replaceChildren(...list.items.map((w) => card(w, dex)));
}
addEventListener("hashchange", show);
show();
