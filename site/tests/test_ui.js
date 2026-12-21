// Dependency-free rendering regression checks for ClearView UI.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const dir = path.resolve(__dirname, "..");
const data = JSON.parse(fs.readFileSync(path.join(dir, "dist/data/site-data.json"), "utf8"));
const source = fs.readFileSync(path.join(dir, "src/app.js"), "utf8");
const index = fs.readFileSync(path.join(dir, "src/index.html"), "utf8");
assert.match(source, /\binit\(\);\s*$/);
const elements = new Map();
class ElementMock {
  constructor() { this.attributes = []; this.hidden = true; this.innerHTML = ""; this.classList = { toggle() {} }; }
  focus() {}
}
const document = {
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, new ElementMock());
    return elements.get(id);
  },
  body: new ElementMock(),
  activeElement: new ElementMock(),
};
const context = vm.createContext({ assert, data, document, HTMLElement: ElementMock });
const run = code => vm.runInContext(code, context);
run(source.replace(/\binit\(\);\s*$/, ""));
run("state.data = data");
const routes = [...index.matchAll(/<button class="nav-btn(?: active)?" data-route="([^"]+)">/g)].map(m => m[1]);
assert.deepEqual(routes, ["front-door", "one-thing", "voice", "craft", "clearview", "retractions"]);
assert.ok(index.indexOf('class="topbar-actions"') < index.indexOf('class="main-nav"'));
let front = run("renderFrontDoor()");
assert.equal((front.match(/<article class="heard-card /g) || []).length, 22);
assert.equal((front.match(/aria-expanded="false"/g) || []).length, 22);
assert.doesNotMatch(front, /badge-E/);
run("state.openedCards.add(data.front_door.sayings[0].id)");
front = run("renderFrontDoor()");
assert.match(front, /class="heard-card open"/);
assert.match(front, /Reading notes &middot; interpretation/);
assert.match(front, /Verify 3 Layers/);
assert.match(front, /aria-expanded="true"/);
run("state.openedCards.add(data.front_door.teachings[0].id)");
assert.match(run("renderFrontDoor()"), /ClearView &middot; reading notes/);
let voice = run("renderVoice()");
assert.match(voice, /id="voice-tools-panel"[^>]*hidden/);
assert.equal((voice.match(/class="cont-entry /g) || []).length, 329);
run('state.voice.mode = "cards"');
assert.doesNotMatch(run("renderVoice()"), /id="voice-tools-panel"[^>]*hidden/);
run("state.voiceToolsOpen = false");
assert.match(run("renderVoice()"), /id="voice-tools-panel"[^>]*hidden/);
run('state.voice.mode = "continuous"; state.voiceToolsOpen = true');
assert.doesNotMatch(run("renderVoice()"), /id="voice-tools-panel"[^>]*hidden/);
run("openVerifyDrawer(data.front_door.sayings[0].passage_id)");
const drawer = document.getElementById("drawer-body").innerHTML;
assert.equal(document.getElementById("verify-drawer").hidden, false);
assert.match(drawer, /layer-translation/);
assert.match(drawer, /layer-original/);
assert.match(drawer, /layer-notes/);
assert.match(drawer, /Textus Receptus Greek/);
assert.match(drawer, /King James Version/);
assert.match(drawer, /Modern English translation/);
assert.match(index, /<link rel="canonical" href="https:\/\/clearview\.clearforge\.dev\/" \/>/);
assert.match(index, /<meta property="og:url" content="https:\/\/clearview\.clearforge\.dev\/" \/>/);
assert.match(index, /<meta property="og:image" content="https:\/\/clearview\.clearforge\.dev\/og-card\.png" \/>/);
assert.match(index, /<meta name="twitter:image" content="https:\/\/clearview\.clearforge\.dev\/og-card\.png" \/>/);
assert.doesNotMatch(source, /Zoom out all/);
assert.doesNotMatch(source, /GalacticChristianity/);
run("state.openedCards.clear()");
assert.match(run("renderFrontDoor()"), />Explore all</);
assert.doesNotMatch(run("renderFrontDoor()"), /Zoom out all/);
context.manifest = JSON.parse(fs.readFileSync(path.join(dir, "dist/manifest.json"), "utf8"));
run("state.manifest = manifest");
const retractions = run("renderRetractions()");
assert.match(retractions, /Corrections and editorial history/);
assert.match(retractions, /Claude, Grok, Gemini, and ChatGPT/);
assert.equal((retractions.match(/Retraction #/g) || []).length, 9);
assert.match(run("renderClearView()"), /How to read this document/);
assert.match(run("renderClearView()"), /Appendix A — Reading list/);
assert.match(retractions, /Every input hash below corresponds to the audited source artifact listed in the build manifest\./);
assert.equal(Object.keys(context.manifest.inputs).length > 0, true);
for (const [artifact, hash] of Object.entries(context.manifest.inputs)) {
  assert.ok(retractions.includes(`<tr><td class="mono">${artifact}</td><td class="mono">${hash}</td></tr>`), `Missing manifest row: ${artifact}`);
}
// Kingdom entry points, the eight curated source passages and reciprocal reading links.
const kingdom = data.reading_paths.find(p => p.id === "king-and-kingdom");
assert.equal(data.reading_paths[0].id, kingdom.id);
assert.equal(kingdom.passage_ids.length, 8);
assert.deepEqual(kingdom.passage_ids.map(id => data.passages.find(p => p.id === id).reference), kingdom.references);
assert.match(run("renderFrontDoor()"), /data-open-path="king-and-kingdom"/);
run('state.oneThingTab = "guide"');
const guide = run("renderOneThing()");
assert.match(guide, /Editorial connections/);
assert.equal((guide.match(/<dt>/g) || []).length, 6);
for (const [, id] of guide.matchAll(/data-jump-passage="([^"]+)"/g)) {
  assert.ok(data.passages.some(p => p.id === id));
}
for (const tab of ["craft", "relationship", "justice", "attention", "galactic"]) {
  run(`state.companionTab = "${tab}"`);
  const essay = run("renderCraft()");
  assert.match(essay, /data-route="one-thing" data-route-param="guide"/);
  assert.match(essay, /data-jump-passage=/);
}
assert.match(retractions, /The King and His Kingdom/);
// The primary flag and the separately curated spoken ellipses are distinct.
run('state.voice.mode = "cards"; state.voice.query = "Matthew 26:26"');
const supperCard = run("renderVoice()");
assert.match(supperCard, /Spoken selection ellipsis/);
assert.doesNotMatch(supperCard, /Primary text ellipsis/);
run('state.voice.query = ""; state.oneThingTab = "paths"; state.activePathId = "king-and-kingdom"');
const kingdomReader = run("renderOneThing()");
assert.equal((kingdomReader.match(/class="path-step"/g) || []).length, 8);
assert.match(kingdomReader, /Curated reading/);
assert.doesNotMatch(kingdomReader, /8 passages &middot; 8 passages/);
assert.doesNotMatch(kingdomReader, /every passage stays untouched/);
console.log("ClearView UI rendering checks passed (navigation, 22 cards, 329 passages, filter defaults/overrides, source audit, SEO metadata, branding).");
