"use strict";
(async () => {
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const gate = (t, p) => { $("gateT").textContent = t; $("gateP").textContent = p; };
addEventListener("hashchange", () => location.reload());

/* ---------- unlock ---------- */
const DATA = await (async () => {
  const k = location.hash.slice(1);
  if (!/^[\w-]{43}$/.test(k)) { gate("This map is locked", "Open it with the full link, including everything after the # sign."); return; }
  try {
    const raw = Uint8Array.from(atob(k.replace(/-/g, "+").replace(/_/g, "/") + "="), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    const r = await fetch("places.enc", {cache: "no-cache"});
    if (!r.ok) throw new Error("net");
    const b = new Uint8Array(await r.arrayBuffer());
    const d = await crypto.subtle.decrypt({name: "AES-GCM", iv: b.slice(0, 12)}, key, b.slice(12));
    return JSON.parse(new TextDecoder().decode(d));
  } catch (e) {
    if (e.name === "OperationError" || e.name === "InvalidCharacterError") gate("This link doesn't fit", "The key after the # sign is wrong or out of date. Ask for the current link.");
    else gate("The map didn't load", "Check your connection, then reload the page.");
  }
})();
if (!DATA) return;
$("gate").hidden = true; $("app").hidden = false;

/* ---------- time: always Berlin, whatever the phone is set to ---------- */
const DAY = 1440, WD = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"], MO = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const fmtB = new Intl.DateTimeFormat("en-GB", {timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"});
const now = () => { const o = {}; for (const x of fmtB.formatToParts(new Date())) o[x.type] = x.value; return {d: `${o.year}-${o.month}-${o.day}`, m: +o.hour * 60 + +o.minute}; };
const utc = ds => { const [y, m, d] = ds.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const plus = (ds, n) => { const t = utc(ds); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dow = ds => (utc(ds).getUTCDay() + 6) % 7;
const dlabel = ds => `${WD[dow(ds)]} ${+ds.slice(8)} ${MO[+ds.slice(5, 7) - 1]}`;
const hm = m => { m = ((m % DAY) + DAY) % DAY; return String(m / 60 | 0).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };

const SHUTDAY = new Set(["2026-12-25", "2026-12-26", "2027-01-01"]);
const HOLI = new Set(["2026-12-24", "2026-12-31", ...SHUTDAY]);
/* Berlin shops must close by 14:00 on 24 December */
const XMAS = "2026-12-24", by14 = h => h.split(",").filter(r => r < "14:00").map(r => { const [a, b] = r.split("-"); return `${a}-${b > "14:00" || b < a ? "14:00" : b}`; }).join(",") || "-";
/* c: "" fine, "?" holiday hours not confirmed, "law" shops closed on a public holiday */
const hoursOn = (p, ds) => {
  if (p.z) return {h: null, c: ""};
  if (p.s[ds] != null) return {h: p.s[ds], c: "", dated: 1};
  const h = p.w[dow(ds)];
  if (h === "-" || (h === "24h" && !p.j)) return {h, c: ""};
  if (p.t && SHUTDAY.has(ds)) return {h: "-", c: "law"};
  if (p.t && ds === XMAS) return {h: by14(h), c: "?", law: 1};
  if (HOLI.has(ds) || (ds > DATA.covered && ds <= "2027-01-06")) return {h, c: "?"};
  return {h, c: ""};
};
const parse = h => !h || h === "-" ? [] : h === "24h" ? [[0, DAY]] : h.split(",").map(r => { const [a, b] = r.split("-").map(t => +t.slice(0, 2) * 60 + +t.slice(3)); return [a, b <= a ? b + DAY : b]; });
const pretty = h => h == null ? "Not listed" : h === "-" ? "Closed" : h === "24h" ? "Open all day" : h.replace(/24:00/g, "00:00").replace(/-/g, "–").replace(/,/g, ", ");

let base = now().d;
const spans = p => {
  if (p._b === base) return p._s;
  const out = [];
  for (let i = -1; i <= 9; i++) { const o = hoursOn(p, plus(base, i)); for (const [a, b] of parse(o.h)) out.push([i * DAY + a, i * DAY + b, o.c]); }
  out.sort((a, b) => a[0] - b[0]);
  const m = [];
  for (const s of out) { const l = m[m.length - 1]; if (l && s[0] <= l[1]) { l[1] = Math.max(l[1], s[1]); l[2] = l[2] || s[2]; } else m.push([...s]); }
  p._b = base; return p._s = m;
};
const stateAt = (p, t) => {
  const s = spans(p), cur = s.find(x => t >= x[0] && t < x[1]);
  return cur ? {open: 1, until: cur[1], c: cur[2]} : {open: 0, next: s.find(x => x[0] > t)};
};

const FROM = {you: "you have a table", own: "their own notice", google: "Google entry", booking: "booking page", press: "this year's press"};

/* ---------- state ---------- */
const GR = {
  food: ["Food and drink", '<path d="M7 3v6a2.5 2.5 0 0 0 5 0V3M9.500 11.500V21M17 21v-7h-2.500C14.500 8 15.500 4 17 3z"/>'],
  grocery: ["Groceries", '<path d="M3.500 10h17l-1.500 9.500h-14zM8 10l3-6M16 10l-3-6M9 13.500v3M12 13.500v3M15 13.500v3"/>'],
  art: ["Art", '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 16l5-5 4 4 3-3 4 4"/>'],
  climb: ["Climbing", '<path d="M3 20L9.500 7l4 7.500L15.500 11 21 20z"/>'],
  shop: ["Shops", '<path d="M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0"/>'],
  sight: ["Sights", '<path d="M12 3l5 7h-3l4 6H6l4-6H7zM12 16v5"/>']
};
const svg = g => `<svg viewBox="0 0 24 24" aria-hidden="true">${GR[g][1]}</svg>`;
const P = DATA.places; P.forEach((p, i) => p.i = i);
const hasFit = P.some(p => p.f);
let S = {tab: "map", pd: "", pv: {}, done: [], defs: [], pick: false, sure: false, mode: "now", day: 0, t: 1140, g: [], sort: "near", stay: 0, h: 44};
try { const o = JSON.parse(localStorage.getItem("my-map") || "{}"); S = {...S, g: o.g || [], sort: o.sort || S.sort, h: o.h || 44, tab: o.tab || "map", pd: o.pd || "", pv: o.pv || {}, done: o.done || [], defs: o.defs || []}; } catch {}
S.g = S.g.filter(g => GR[g]);
const save = () => { try { localStorage.setItem("my-map", JSON.stringify({g: S.g, sort: S.sort, h: S.h, tab: S.tab, pd: S.pd, pv: S.pv, done: S.done, defs: S.defs})); } catch {} };
let me = null, sel = -1, q = "", R = null; /* R: the plan route shown on the map */
const stopNo = p => R ? R.stops.findIndex(s => s.p === p.i) + 1 : 0;

$("sort").innerHTML = `<option value="near">Nearest</option>${hasFit ? '<option value="fit">Best for me</option>' : ""}<option value="close">Closing soonest</option><option value="rate">Top rated</option><option value="name">A to Z</option>`;
if (![...$("sort").options].some(o => o.value === S.sort)) S.sort = "near";
$("sort").value = S.sort;

const dist = (a, p) => { const r = Math.PI / 180, x = (p.x - a.lng) * r * Math.cos((p.y + a.lat) / 2 * r), y = (p.y - a.lat) * r; return Math.hypot(x, y) * 6371000; };
const km = m => m < 950 ? Math.max(10, Math.round(m / 10) * 10) + " m" : m < 9950 ? (m / 1000).toFixed(1) + " km" : Math.round(m / 1000) + " km";

const when = () => S.mode === "at" ? S.day * DAY + S.t : now().m;
const words = (p, t) => {
  if (p.zl) return ["shut", p.zl];
  if (p.z === "paused") return ["shut", "Temporarily closed"];
  if (p.z === "nohours") return ["shut", "Hours not listed"];
  const s = stateAt(p, t);
  if (s.open) {
    const left = s.until - t;
    if (left > 3 * DAY) return ["open", "Open all day"];
    return [left <= 60 ? "soon" : "open", left <= 60 && S.mode !== "at" ? `Closes in ${left} min` : `Open until ${hm(s.until)}`, s.c];
  }
  if (!s.next) return ["shut", "Closed for the next days"];
  const a = Math.floor(s.next[0] / DAY), b = Math.floor(t / DAY);
  return ["shut", `Closed, opens ${a === b ? "" : a === b + 1 && S.mode !== "at" ? "tomorrow " : dlabel(plus(base, a)) + " "}${hm(s.next[0])}`, s.next[2]];
};

/* ---------- map ---------- */
const map = L.map("map", {zoomControl: false, attributionControl: true}).setView([52.512, 13.39], 12);
map.attributionControl.setPrefix(false);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'}).addTo(map);
const z16 = () => $("map").classList.toggle("z16", map.getZoom() >= 16); map.on("zoomend", z16); z16();
const icon = (p, c, on) => L.divIcon({className: `pin ${c}${on ? " sel" : ""}`, html: stopNo(p) ? `<b>${stopNo(p)}</b>` : svg(p.g), iconSize: on ? [36, 36] : [28, 28]});
for (const p of P) {
  const n = document.createElement("span"); n.textContent = p.n;
  p._m = L.marker([p.y, p.x], {icon: icon(p, "shut"), title: p.n, alt: p.n, keyboard: false}).bindTooltip(n, {permanent: true, direction: "right", offset: [12, 0], className: "lbl"});
  p._m.on("click", () => pick(p.i, true));
}
let meDot, meRing, follow = false, watch = null, first = true, lastDraw = null;
const isMobile = () => innerWidth < 900;

/* ---------- list ---------- */
const fuzzy = t => { const d = plus(base, Math.floor(t / DAY)); return HOLI.has(d) || (d > DATA.covered && d <= "2027-01-06"); };
function shown() {
  if (R) return R.stops.map(s => P[s.p]);
  const t = when(), w = q.trim().toLocaleLowerCase("de");
  return P.filter(p => {
    if (S.pick && !(p.f >= 2)) return false;
    if (S.g.length && !S.g.includes(p.g)) return false;
    if (w && !`${p.n} ${p.k} ${p.a} ${p.d || ""} ${p.y1 || ""}`.toLocaleLowerCase("de").includes(w)) return false;
    if (S.mode === "all") return true;
    if (p.z) return false;
    const s = stateAt(p, t); return s.open && s.until - t >= S.stay && !(S.sure && fuzzy(t) && s.c);
  });
}
const say = (p, x, o) => o.h === "-" && p.q && p.q[x] === "booking" ? "No tables" : pretty(o.h);
const HD = ["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-31", "2027-01-01"];
function detail(p) {
  const g = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.n + ", " + p.a)}&query_place_id=${encodeURIComponent(p.p)}`;
  const d = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(p.n + ", " + p.a)}&destination_place_id=${encodeURIComponent(p.p)}&travelmode=transit`;
  const hol = p.z ? "" : HD.filter(x => x >= base).map(x => { const o = hoursOn(p, x);
    return `<div><span>${dlabel(x)}</span><b class="${o.c === "?" ? "m" : o.h === "-" ? "n" : "y"}">${esc(o.c === "?" ? "Not confirmed" : say(p, x, o))}</b>${o.law ? "<span>14:00 at the latest, by law</span>" : o.c === "?" ? `<span>usually ${esc(pretty(o.h).toLowerCase())}</span>` : o.c === "law" ? "<span>shops shut by law</span>" : p.q && FROM[p.q[x]] ? `<span>${FROM[p.q[x]]}</span>` : !o.dated && o.h === "-" ? "<span>usual day off</span>" : ""}</div>`; }).join("");
  const wk = p.z ? "" : `<details><summary>Next seven days</summary><dl class="wk">${[0,1,2,3,4,5,6].map(i => { const x = plus(base, i), o = hoursOn(p, x); return `<dt class="${i ? "" : "td"}">${dlabel(x)}</dt><dd class="${i ? "" : "td"}">${esc(pretty(o.h))}${o.c === "?" ? ' <span class="ub">not confirmed</span>' : ""}</dd>`; }).join("")}</dl></details>`;
  return `<div class="more">
    ${p.d ? `<p>${esc(p.d)}</p>` : ""}
    ${p.y1 ? `<p><span class="k">For you:</span> ${esc(p.y1)}</p>` : ""}
    ${p.b ? `<p><span class="k">Go for:</span> ${esc(p.b)}</p>` : ""}
    ${p.o ? `<p><span class="k">Good to know:</span> ${esc(p.o)}</p>` : ""}
    ${p.v ? `<p class="warn">${esc(p.v)}</p>` : ""}
    ${hol ? `<div class="hol">${hol}</div>` : ""}${wk}
    <p>${esc(p.a)}${p.tel ? `<br>${esc(p.tel)}` : ""}<br>${p.r.toFixed(1)} of 5 on Google from ${p.c.toLocaleString("en")} reviews${p.e ? `, ${esc(p.e)}` : ""}</p>
    <div class="acts"><a href="${esc(d)}" target="_blank" rel="noopener">Directions</a><a href="${esc(g)}" target="_blank" rel="noopener">Google Maps</a>${p.tel ? `<a href="tel:${esc(p.tel.replace(/ /g, ""))}">Call</a>` : ""}</div>
    ${p.u && p.u.length ? `<p class="src">Sources: ${p.u.map(u => { let h = u; try { h = new URL(u).hostname.replace(/^www\./, ""); } catch {} return /^https?:\/\//.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(h)}</a>` : ""; }).join(", ")}</p>` : ""}
  </div>`;
}
const FIT = {3: "Top pick for you", 2: "Likely to suit you", 0: "Probably not for you"};
const xline = p => p.z || base > "2026-12-26" ? "" : HD.slice(0, 3).filter(x => x >= base).map(x => { const o = hoursOn(p, x); return `${+x.slice(8)} Dec ${o.c === "?" ? "unconfirmed" : say(p, x, o).toLowerCase().replace(/(\d\d):00/g, "$1")}`.replace(/ /g, "\u00a0"); }).join(" · ");
function draw() {
  const n = now(); if (n.d !== base) { base = n.d; days(); }
  const t = when(), L1 = shown();
  const key = {near: p => me ? dist(me, p) : p.n, close: p => { const s = p.z ? {} : stateAt(p, t); return s.open ? s.until : 1e6 + (s.next ? s.next[0] : 1e6); }, rate: p => -p.r * 1e6 - p.c, name: p => p.n, fit: p => -(p.f || 0) * 1e8 + (me ? dist(me, p) : 0)}[S.sort];
  if (!R) L1.sort((a, b) => { const x = key(a), y = key(b); return typeof x === "string" ? x.localeCompare(y, "de") : x - y; });
  const on = new Set(L1.map(p => p.i));
  for (const p of P) {
    const [c] = words(p, t), k = c + (p.i === sel) + stopNo(p);
    if (on.has(p.i) || p.i === sel) { if (p._k !== k) { p._m.setIcon(icon(p, c, p.i === sel)); p._m.setZIndexOffset(p.i === sel ? 2000 : c === "shut" ? 0 : 500); p._k = k; } if (!map.hasLayer(p._m)) p._m.addTo(map); }
    else if (map.hasLayer(p._m)) p._m.remove();
  }
  const at = S.mode === "at" ? `open ${dlabel(plus(base, Math.floor(t / DAY)))} at ${hm(t)}` : S.mode === "now" ? `open now, ${hm(t)}` : L1.length === 1 ? "place" : "places";
  $("count").textContent = R ? "Dashed lines show the order, not the way. Tap Directions for that." : `${L1.length} ${at}${me && S.sort === "near" ? ", nearest first" : ""}`;
  const top = $("list").scrollTop;
  $("rows").innerHTML = L1.map(p => {
    const [c, w0, u0] = words(p, t), n = stopNo(p), s = n && R.stops[n - 1], u = n ? "" : u0;
    const w = n ? `${n}. Planned ${s.a}–${s.b}` : w0;
    return `<li id="p${p.i}" class="${c}"><button class="hd" type="button" data-i="${p.i}" aria-expanded="${p.i === sel}"><span class="ic">${svg(p.g)}</span><b>${esc(p.n)}</b><span class="km">${me ? km(dist(me, p)) : ""}</span><span class="st">${esc(p.k)}${FIT[p.f] ? ` · <span class="fit">${FIT[p.f]}</span>` : ""}<br><em>${esc(w)}</em>${u === "?" ? ' <span class="ub">· holiday hours not confirmed</span>' : ""}${(n || S.mode === "all") && xline(p) ? `<br><span class="xl">${esc(xline(p))}</span>` : ""}</span></button>${p.i === sel ? detail(p) : ""}</li>`;
  }).join("") || `<li class="none">Nothing matches. Try another time or fewer filters.</li>`;
  $("list").scrollTop = top; lastDraw = me && {...me};
}
function pick(i, fromMap) {
  sel = !fromMap && sel === i ? -1 : i;
  if (sel < 0) return draw();
  const p = P[i]; setFollow(false); draw();
  if (!fromMap) { if (S.h < 30 && isMobile()) size(44); map.setView([p.y, p.x], Math.max(map.getZoom(), 15), {animate: true}); }
  else if (S.h > 60 && isMobile()) size(44);
  const el = $("p" + i); if (el && !$("list").hidden) $("list").scrollTop += el.getBoundingClientRect().top - $("list").getBoundingClientRect().top;
}

/* ---------- controls ---------- */
function days() {
  $("days").innerHTML = [0,1,2,3,4,5,6,7,8,9].slice(0, 9).map(i => `<button class="chip" type="button" data-d="${i}" aria-pressed="${i === S.day}">${i === 0 ? "Today" : i === 1 ? "Tomorrow" : dlabel(plus(base, i))}</button>`).join("");
}
function ui() {
  document.querySelectorAll("[data-mode]").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === S.mode));
  $("atbox").hidden = S.mode !== "at"; $("stay").hidden = S.mode === "all";
  $("t").value = S.t; $("tOut").textContent = hm(S.t) + (S.t >= DAY ? `, night to ${dlabel(plus(base, S.day + 1))}` : `, ${S.day ? dlabel(plus(base, S.day)) : "today"}`);
  $("groups").innerHTML = (S.mode !== "all" && fuzzy(when()) ? `<button class="chip" type="button" data-sure="1" aria-pressed="${S.sure}">Confirmed hours only</button>` : "") + (hasFit ? `<button class="chip" type="button" data-pick="1" aria-pressed="${S.pick}">Picks for me<small>${P.filter(p => p.f >= 2).length}</small></button>` : "") + Object.entries(GR).map(([k, v]) => `<button class="chip" type="button" data-g="${k}" aria-pressed="${S.g.includes(k)}">${v[0]}<small>${P.filter(p => p.g === k).length}</small></button>`).join("");
  document.querySelectorAll("[data-d]").forEach(b => b.setAttribute("aria-pressed", +b.dataset.d === S.day));
  if (sel >= 0 && !shown().some(p => p.i === sel)) sel = -1;
  save(); draw();
}
document.querySelector(".seg").addEventListener("click", e => { const b = e.target.closest("[data-mode]"); if (!b) return; if (b.dataset.mode === "at" && S.mode !== "at") { S.day = 0; S.t = Math.min(1620, Math.max(360, Math.ceil(now().m / 30) * 30)); } S.mode = b.dataset.mode; ui(); $("list").scrollTop = 0; });
$("days").addEventListener("click", e => { const b = e.target.closest("[data-d]"); if (b) { S.day = +b.dataset.d; ui(); } });
$("groups").addEventListener("click", e => { if (e.target.closest("[data-pick],[data-sure]")) { if (e.target.closest("[data-sure]")) S.sure = !S.sure; else S.pick = !S.pick; const x = $("groups").scrollLeft; ui(); $("groups").scrollLeft = x; return; } const b = e.target.closest("[data-g]"); if (!b) return; const g = b.dataset.g, x = $("groups").scrollLeft; S.g = S.g.includes(g) ? S.g.filter(y => y !== g) : [...S.g, g]; ui(); $("groups").scrollLeft = x; });
$("t").addEventListener("input", e => { S.t = +e.target.value; ui(); });
$("stay").addEventListener("change", e => { S.stay = +e.target.value; ui(); });
$("sort").addEventListener("change", e => { S.sort = e.target.value; ui(); $("list").scrollTop = 0; });
$("q").addEventListener("input", e => { q = e.target.value; draw(); });
$("rows").addEventListener("click", e => { const b = e.target.closest(".hd"); if (b) pick(+b.dataset.i); });
$("fit").addEventListener("click", () => { setFollow(false); const l = shown(); if (l.length) map.fitBounds(l.map(p => [p.y, p.x]), {padding: [30, 30], maxZoom: 15}); });

/* map height: tap to toggle, drag to set */
function size(h) { S.h = h; $("app").className = ""; $("mapwrap").style.height = isMobile() ? h + "%" : ""; $("mapbtns").classList.toggle("flat", isMobile() && h < 30); map.invalidateSize({pan: false}); save(); }
let drag = null;
$("grip").addEventListener("pointerdown", e => { drag = {y: e.clientY, h: S.h, moved: false}; $("grip").setPointerCapture(e.pointerId); });
$("grip").addEventListener("pointermove", e => { if (!drag) return; const d = e.clientY - drag.y; if (Math.abs(d) > 4) drag.moved = true; if (drag.moved) size(Math.round(Math.min(78, Math.max(14, drag.h + d / innerHeight * 100)))); });
$("grip").addEventListener("pointerup", () => { const d = drag; drag = null; if (d && d.moved) $("grip").dataset.skip = "1"; });
$("grip").addEventListener("click", () => { if ($("grip").dataset.skip) { delete $("grip").dataset.skip; return; } size(S.h > 30 ? 16 : 44); });
addEventListener("resize", () => size(S.h));

/* ---------- live location ---------- */
function setFollow(v) { follow = v; $("locate").setAttribute("aria-pressed", v); }
function tell(t, btn) { $("gps").hidden = !t; $("gpsT").textContent = t || ""; $("gpsB").hidden = !btn; }
function got(o) {
  const c = o.coords; me = {lat: c.latitude, lng: c.longitude}; $("locate").classList.add("on");
  if (!meDot) {
    meRing = L.circle(me, {radius: c.accuracy, stroke: false, fillColor: "#1a66ff", fillOpacity: .13, interactive: false}).addTo(map);
    meDot = L.marker(me, {icon: L.divIcon({className: "me", html: "<i></i>", iconSize: [22, 22]}), interactive: false, zIndexOffset: 3000, title: "You are here"}).addTo(map);
  } else { meDot.setLatLng(me); meRing.setLatLng(me).setRadius(c.accuracy); }
  const far = dist(me, {y: 52.512, x: 13.39});
  if (first) { first = false; if (far < 60000 && !R) { setFollow(true); map.setView(me, 14); } }
  else if (follow) map.panTo(me);
  tell(far > 60000 ? `You're ${km(far)} from central Berlin. The dot is on the map where you are.` : c.accuracy > 500 ? `Rough position, within ${km(c.accuracy)}. Turn on Precise Location for a sharper dot.` : "");
  if (!lastDraw || dist(lastDraw, {y: me.lat, x: me.lng}) > 25) draw();
}
function lost(e) {
  if (e.code === 1) { stop(); $("locate").classList.remove("on"); tell("Location is blocked for this page. Allow it in your browser's site settings, then tap the button.", true); }
  else if (!me) tell("Looking for your position. This works better near a window or outside.", true);
}
function stop() { if (watch != null) navigator.geolocation.clearWatch(watch); watch = null; }
function start() {
  if (!navigator.geolocation) return tell("This browser can't share its location.", false);
  stop(); if (!me) tell("Allow location to see yourself on the map.", true);
  watch = navigator.geolocation.watchPosition(got, lost, {enableHighAccuracy: true, maximumAge: 4000, timeout: 20000});
}
$("gpsB").addEventListener("click", start);
$("locate").addEventListener("click", () => { if (!me) return start(); setFollow(!follow); if (follow) map.setView(me, Math.max(map.getZoom(), 15)); });
map.on("dragstart", () => setFollow(false));
document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (watch != null) start(); draw(); } });
setInterval(() => { if (!document.hidden && S.mode === "now") draw(); }, 30000);

$("foot").innerHTML = `<p>Holiday hours were checked on ${dlabel(DATA.checked)} 2026 against each place's own site, Google's dated entries, booking pages and this year's press. The box for each holiday says which one it rests on. "Not confirmed" means none of them covers that day, so call first.</p><p>Usual weekly hours, ratings and positions come from Google Maps. Dated hours run to ${dlabel(DATA.covered)}. Distances are straight lines.</p><p>No longer there: ${DATA.gone.map(esc).join(", ")}.</p><p>The "For you" notes are Claude's judgement.</p><p>Your location stays on this phone.</p>`;

/* ---------- plan ---------- */
const PL = DATA.plan, LV = {3: ["hi", "High risk"], 2: ["mid", "Medium risk"], 1: ["lo", "Low risk"]};
let line = null;
const gdir = (from, p, mode) => `https://www.google.com/maps/dir/?api=1&origin=${from.y},${from.x}&destination=${p.p ? encodeURIComponent(p.n + ", " + p.a) + "&destination_place_id=" + encodeURIComponent(p.p) : p.y + "," + p.x}&travelmode=${mode}`;
const cur = () => { const d = PL.days.find(x => x.d === S.pd) || PL.days[0], v = d.v[S.pv[d.d]] ? S.pv[d.d] : d.def || "A"; return {d, v, x: d.v[v]}; };
const risk = ([l, t]) => `<p class="risk ${LV[l][0]}"><b>${LV[l][1]}.</b> ${esc(t)}</p>`;
const leg = (l, from, to) => `<li class="leg"><span>${esc(l.t)}</span><a href="${esc(gdir(from, to, l.w ? "walking" : "transit"))}" target="_blank" rel="noopener">Directions</a></li>`;
function plan() {
  const {d, v, x} = cur();
  $("pdays").innerHTML = PL.days.map(k => `<button type="button" data-pd="${k.d}" aria-pressed="${k === d}">${dlabel(k.d)}</button>`).join("");
  $("pvars").innerHTML = Object.entries(d.v).map(([k, o]) => `<button type="button" data-pv="${k}" aria-pressed="${k === v}"><b>${k}</b><span>${esc(o.t)}</span><small>${esc(o.k)}</small></button>`).join("");
  let from = PL.home, n = 0;
  const steps = x.stops.map(s => {
    const p = P[s.p], o = hoursOn(p, d.d), l = (s.pause ? leg(s.pause, from, PL.home) + `<li class="stop home"><i>S</i><div><p>${esc(s.pause.a)}</p></div></li>` : "") + (s.leg ? leg(s.leg, s.home ? PL.home : from, p) : ""); from = p; n++;
    return `${l}<li class="stop"><i>${n}</i><div><p class="tm">${esc(s.a)}–${esc(s.b)}${s.opt ? " <span>optional</span>" : ""}</p>
      <button class="pl" type="button" data-stop="${n - 1}">${esc(p.n)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6-5.500-6-11a6 6 0 0 1 12 0c0 5.500-6 11-6 11z"/><circle cx="12" cy="10" r="2"/></svg></button>
      <p class="hrs">Open ${esc(pretty(o.h))}${p.q && FROM[p.q[d.d]] ? `, ${FROM[p.q[d.d]]}` : ""}</p><p>${esc(s.t)}</p>${s.r ? risk(s.r) : ""}</div></li>`;
  }).join("");
  $("pbody").innerHTML = `<p class="lead">${esc(x.s)}</p><p class="wx">${esc(d.w)}</p>
    <button class="big" type="button" data-route="1">Show this route on the map</button>
    <h2>Risks</h2>${x.risks.map(risk).join("")}
    <h2>Before you go</h2><ul class="todo">${x.todo.map((t, i) => { const id = d.d.slice(8) + v + i; return `<li><label><input type="checkbox" data-done="${id}"${S.done.includes(id) ? " checked" : ""}><span>${esc(t.t)}</span></label>${t.u ? `<a href="${esc(t.u)}" target="_blank" rel="noopener">${esc(t.l || "Book")}</a>` : ""}${t.tel ? `<a href="tel:${esc(t.tel.replace(/ /g, ""))}">Call</a>` : ""}</li>`; }).join("")}</ul>
    <h2>Route</h2><ol class="steps">${steps}${leg(x.back, from, PL.home)}</ol>
    <h2>If it goes wrong</h2><ul class="alt">${x.alt.map(t => `<li>${esc(t)}</li>`).join("")}</ul>
    <p class="note">${esc(PL.note)}</p>`;
}
function tab(t) { S.tab = t; $("app").dataset.tab = t; document.querySelectorAll("[data-tab-to]").forEach(b => b.setAttribute("aria-pressed", b.dataset.tabTo === t)); if (t === "plan") plan(); save(); map.invalidateSize({pan: false}); }
function route(on, i) {
  if (line) { line.remove(); line = null; }
  R = null; sel = -1;
  if (on) {
    const {d, v, x} = cur(); R = {stops: x.stops}; setFollow(false);
    const pts = [...x.stops.flatMap((s, i) => s.home || !i ? [PL.home, P[s.p]] : [P[s.p]]), PL.home].map(p => [p.y, p.x]);
    line = L.layerGroup([L.polyline(pts, {color: "#1a66ff", weight: 3, opacity: .75, dashArray: "2 8", interactive: false}), L.marker(pts[0], {icon: L.divIcon({className: "pin home", html: "<b>S</b>", iconSize: [28, 28]}), title: PL.home.n, alt: PL.home.n, keyboard: false})]).addTo(map);
    $("routeT").textContent = `${dlabel(d.d)}, plan ${v}: ${x.t}`;
    tab("map"); if (S.h < 30 && isMobile()) size(44);
    if (i == null) { draw(); map.fitBounds(pts, {padding: [34, 34], maxZoom: 15}); } else pick(x.stops[i].p);
  } else draw();
  $("route").hidden = !R; $("filters").hidden = !!R; $("list").scrollTop = i == null ? 0 : $("list").scrollTop;
}
$("tabs").addEventListener("click", e => { const b = e.target.closest("[data-tab-to]"); if (b) tab(b.dataset.tabTo); });
$("routeP").addEventListener("click", () => tab("plan"));
$("routeX").addEventListener("click", () => route(false));
$("plan").addEventListener("click", e => {
  const b = e.target.closest("[data-pd],[data-pv],[data-route],[data-stop]"); if (!b) return; const k = b.dataset;
  if (k.pd) { S.pd = k.pd; save(); plan(); $("plan").scrollTop = 0; }
  else if (k.pv) { S.pv = {...S.pv, [cur().d.d]: k.pv}; save(); plan(); }
  else route(true, k.stop == null ? null : +k.stop);
});
$("plan").addEventListener("change", e => { const id = e.target.dataset.done; if (!id) return; S.done = e.target.checked ? [...S.done, id] : S.done.filter(x => x !== id); save(); });
if (PL) { for (const d of PL.days) if (d.def && !S.defs.includes(d.d + d.def)) { S.defs = [...S.defs, d.d + d.def]; S.pv = {...S.pv, [d.d]: d.def}; } if (!PL.days.some(d => d.d === S.pd) || S.pd < base) S.pd = (PL.days.find(d => d.d >= base) || PL.days[PL.days.length - 1]).d; }
else $("tabs").hidden = true;

days(); size(S.h); ui(); tab(PL ? S.tab : "map"); start();
})();
