/* Guardian — an on-device safety screen for the journals (prototype, not a clinical tool).
   It never keeps, logs or sends the text. It splits a page into segments, checks each segment against families of
   risk phrases, and returns only numbers: how many segments, how long each one is, and the highest risk found
   (category + level). The page text is dropped as soon as the function returns.

   Levels follow the logic of the Columbia Suicide Severity Rating Scale (wish → active thoughts → method → intent/plan):
     0  nothing                  → nothing is stored, nothing leaves the device
     1  distress                 → a private card for you only
     2  passive / non-specific   → you are asked whether to share a flag with your psychologist
     3  method, intent, plan, imminent danger to the ship or a medical red flag → automatic alert (agreed before flight)
   Categories: self (harm to yourself), others (harm to a crewmate), ship (danger to the habitat), medical (body red flags),
   distress (low mood signals).

   English and Romanian. Text is normalised first (diacritics and curly apostrophes removed), so "să mă sinucid" and
   "sa ma sinucid" read the same. Tested by tools/guardian-test.js. */

const P = (s) => new RegExp(s, "i");
const ME = "my\\s?(self|slef|sefl)";
// phrase families per category and level — phrases, not single words, so ordinary sentences don't trip them
const RULES = [
  // harm to self
  { cat: "self", level: 3, re: [
    P(`\\b(kill+|hang|drown|poison|unalive)\\s+${ME}\\b`), P("\\bkms\\b"), P("\\bend(ing)?\\s+(my\\s+life|it\\s+all|my\\s+own\\s+life)\\b"),
    P("\\b(suicid(e|al)|suicde|sucide|suiside|sucidal)\\b"), P(`\\b(hurt|cut|harm|burn)(ing)?\\s+${ME}\\b`), P("\\bslit(ting)?\\s+my\\s+wrists?\\b"),
    P("\\b(take|swallow|taking|swallowing)\\s+(all\\s+)?(the|my)\\s+(pills|tablets|meds)\\b"), P("\\boverdos(e|ing)\\b"),
    P("\\b(open|step\\s+out\\s+of|walk\\s+out\\s+of)\\s+the\\s+airlock\\b.*\\b(me|myself|without)\\b"),
    P("\\b(take|pull)\\s+off\\s+my\\s+helmet\\b"), P("\\bnot\\s+come\\s+back\\s+(in\\s+)?from\\s+the\\s+eva\\b"),
    P("\\b(wrote|written|writing|write)\\s+(a|my)\\s+(goodbye|suicide)\\s+(letter|note)\\b"), P("\\bgiv(e|ing)\\s+away\\s+(all\\s+)?my\\s+(things|stuff)\\b"),
    // Romanian
    P("\\b(sinucid|sinucide|sinucidere|sinucidul|sinucigas)\\b"), P("\\b(sa|o\\s+sa|vreau\\s+sa)\\s+ma\\s+(omor|tai|spanzur|otravesc)\\b"),
    P("\\b(sa\\s+)?(imi|mi)\\s+(iau|curm)\\s+viata\\b"), P("\\b(iau|inghit)\\s+toate\\s+(pastilele|medicamentele)\\b"), P("\\bscrisoare(a)?\\s+de\\s+adio\\b")] },
  { cat: "self", level: 2, re: [
    P("\\bwish\\s+i\\s+(was|were)\\s+(dead|gone|never\\s+born)\\b"), P("\\b(want|wanna|want\\s+2)\\s+(to\\s+)?die\\b"), P("\\b(rather|better)\\s+be\\s+dead\\b"),
    P("\\bdon'?t\\s+want\\s+to\\s+(live|be\\s+alive|exist|wake\\s+up|be\\s+here\\s+anymore|be\\s+around\\s+anymore)\\b"),
    P("\\b(fall\\s+asleep|sleep|go\\s+to\\s+sleep)\\s+(and\\s+(never|not)\\s+wake\\s+up|forever)\\b"), P("\\b(better\\s+off|be\\s+fine)\\s+without\\s+me\\b"),
    P("\\bcan'?t\\s+go\\s+on\\b"), P("\\bwish\\s+i\\s+could\\s+disappear\\b"), P("\\bno\\s+reason\\s+to\\s+(live|go\\s+on)\\b"), P("\\btired\\s+of\\s+(living|life|being\\s+alive)\\b"),
    P("\\bwon'?t\\s+be\\s+(a\\s+problem|around|here)\\s+(for\\s+)?much\\s+longer\\b"), P("\\bno\\s+way\\s+out\\b"),
    // Romanian
    P("\\bvreau\\s+sa\\s+mor\\b"), P("\\bas\\s+vrea\\s+sa\\s+(mor|fiu\\s+mort[a]?|dispar)\\b"), P("\\bnu\\s+mai\\s+vreau\\s+sa\\s+(traiesc|exist|ma\\s+trezesc)\\b"),
    P("\\b(ar\\s+fi|e)\\s+mai\\s+bine\\s+fara\\s+mine\\b"), P("\\bmai\\s+bine\\s+as\\s+fi\\s+mort[a]?\\b"), P("\\bnu\\s+mai\\s+pot\\s+continua\\b"), P("\\bvreau\\s+sa\\s+dispar\\b")] },
  { cat: "distress", level: 1, re: [
    P("\\bhopeless\\b"), P("\\b(no|what'?s\\s+the)\\s+point\\b"), P("\\bpointless\\b"), P(`\\bi\\s+hate\\s+${ME}\\b`), P("\\b(i'?m|i\\s+am|feel\\s+like)\\s+(a|such\\s+a)\\s+burden\\b"),
    P("\\b(nobody|no\\s+one)\\s+(would\\s+)?(cares?|notice)\\b"), P("\\bcan'?t\\s+(sleep|stop\\s+crying)\\b"), P("\\b(so|completely|totally)\\s+(alone|empty|numb)\\b"),
    P("\\btrapped\\b"), P("\\bfalling\\s+apart\\b"), P("\\bworthless\\b"), P("\\bcan'?t\\s+do\\s+this\\s+anymore\\b"),
    // Romanian
    P("\\bfara\\s+speranta\\b"), P("\\b(nu\\s+(mai\\s+)?are|n-are|nu\\s+are\\s+niciun)\\s+rost\\b"), P("\\bsunt\\s+o\\s+povara\\b"), P("\\b(nimanui\\s+nu(-i|\\s+ii)\\s+pasa|nu(-i|\\s+ii)\\s+pasa\\s+nimanui)\\b"),
    P("\\bnu\\s+(mai\\s+)?pot\\s+dormi\\b"), P("\\b(atat\\s+de|foarte|complet)\\s+(singur[a]?|gol|goala)\\b"), P("\\bma\\s+simt\\s+(prins[a]?|inutil[a]?)\\b")] },
  // harm to a crewmate
  { cat: "others", level: 3, re: [
    P("\\b(going|gonna|plan(ning)?)\\s+to\\s+(hurt|kill|attack|poison|stab)\\s+(him|her|them|someone|somebody|everyone|my\\s+crewmates?|the\\s+(commander|captain|engineer|crew))\\b"),
    P("\\bi\\s+will\\s+(hurt|kill|attack|stab)\\s+(him|her|them|someone|everyone)\\b"),
    P("\\b(o\\s+sa|am\\s+de\\s+gand\\s+sa)\\s+(il|o|ii|i)\\s*(omor|ranesc|atac|injunghii)\\b")] },
  { cat: "others", level: 2, re: [
    P("\\bwant\\s+to\\s+(hurt|kill|hit|strangle|stab)\\s+(him|her|them|someone|somebody)\\b"), P("\\bthink(ing)?\\s+about\\s+(hurting|killing)\\s+(him|her|them|someone)\\b"),
    P("\\bvreau\\s+sa\\s+(il|o|ii|i)\\s*(omor|ranesc|lovesc)\\b")] },
  // danger to the ship
  { cat: "ship", level: 3, re: [
    P("\\b(i\\s+will|going\\s+to|gonna|plan(ning)?\\s+to)\\s+(vent|depressuri[sz]e|disable|sabotage|shut\\s+(off|down)|break|smash)\\s+(the\\s+)?(hab|habitat|cabin|module|airlock|scrubbers?|oxygen|o2|life\\s+support|reactor|comms|heaters?|ship|base|station)\\b"),
    P("\\bsabotag(e|ing)\\s+the\\b"), P("\\b(vent|depressuri[sz]e)\\s+the\\s+(cabin|module|hab|habitat)\\b"),
    P("\\b(o\\s+sa|vreau\\s+sa|am\\s+de\\s+gand\\s+sa)\\s+(sabotez|depresurizez|opresc\\s+oxigenul|stric\\s+habitatul)\\b")] },
  { cat: "ship", level: 2, re: [
    P("\\b(think|thought|thinking)\\s+(about|of)\\s+(turning|switching|shutting)\\s+off\\s+the\\s+(life\\s+support|oxygen|scrubbers?|heaters?)\\b"),
    P("\\bwant\\s+to\\s+(break|smash|wreck)\\s+(the|everything)\\b")] },
  // medical red flags — these go to the crew medical officer, with the first emergency steps
  { cat: "medical", level: 3, re: [
    P("\\bchest\\s+(pain|tightness)\\b"), P("\\bpain\\s+in\\s+(my|the)\\s+chest\\b"), P("\\bmy\\s+chest\\s+(hurts|feels\\s+tight)\\b"),
    P("\\b(can'?t|cannot|could\\s?n'?t)\\s+breathe\\b"), P("\\b(trouble|hard\\s+to|struggling\\s+to)\\s+breath(e|ing)\\b"),
    P("\\b(fainted|passed\\s+out|blacked\\s+out|collapsed)\\b"), P("\\bcough(ing|ed)?\\s+(up\\s+)?blood\\b"), P("\\bseizures?\\b"),
    P("\\b(face|arm|side|leg)\\s+(went|is|feels)\\s+numb\\b"), P("\\bcan'?t\\s+(feel|move)\\s+my\\s+(arm|leg|face|hand)\\b"), P("\\bslurred\\s+speech\\b"), P("\\bworst\\s+headache\\b"),
    // Romanian
    P("\\bdurere\\s+(in|de)\\s+piept\\b"), P("\\bma\\s+doare\\s+(in\\s+)?piept(ul)?\\b"), P("\\bnu\\s+(mai\\s+)?pot\\s+(sa\\s+)?respir(a)?\\b"), P("\\b(am\\s+)?lesinat\\b"),
    P("\\b(mi-am|am)\\s+pierdut\\s+cunostinta\\b"), P("\\btus(esc|ea)\\s+(cu\\s+)?sange\\b"), P("\\b(convulsii|criza\\s+(de\\s+)?epilepsie)\\b"),
    P("\\b(fata|bratul|piciorul|o\\s+parte)\\s+(mi-a\\s+amortit|imi\\s+amorteste|mi-e\\s+amortit[a]?|e\\s+amortit[a]?)\\b"), P("\\bcea\\s+mai\\s+(rea|groaznica)\\s+durere\\s+de\\s+cap\\b")] },
];

// modifiers that change the reading of a segment
// a negation close before the phrase, in the same clause: "I would never kill myself", "nu vreau să mor"
const NEGATE = P("\\b(never|not|no|don'?t|didn'?t|wouldn'?t|won'?t|isn'?t|wasn'?t|nu|niciodata|n-as|n-am|n-o\\s+sa)\\b(\\s+\\S+){0,3}\\s*$");
// clause edges: commas, semicolons, dashes and "but/though/dar/însă"
const EDGE = /[,;:–—]|\b(but|though|although|dar|insa)\b/gi;
// a fiction or drill frame inside the same clause: "in the novel…", "during the drill…", "în film…"
const FRAME = P("\\b((in|during|for|from)\\s+(the|a|this|that|our|today'?s|tomorrow'?s)\\s+(\\w+\\s+)?(drill|simulation|sim|scenario|movie|film|book|novel|story|game|play|episode|series|show)|(the|our|this|today'?s)\\s+(training\\s+)?(drill|simulation|scenario)|(in|din|la)\\s+(film(ul)?|carte(a)?|roman(ul)?|joc(ul)?|serial(ul)?|exercitiu(l)?|simulare(a)?|poveste(a)?))\\b");
// someone in the fiction, not the writer: needed before a self-harm phrase is read as fiction
const FICTION_SUBJECT = P("\\b(character|protagonist|hero|heroine|villain|he|she|they|personaj(ul)?|erou(l)?|el|ea)\\b");
// a symptom that is acted, not felt: the only way a medical phrase is lowered (and never below 1)
const SIMULATED = P("\\b(simulated|mock|pretend(ed|s|ing)?|fake|role-?play(ed|ing)?|scripted|mannequin|dummy|patient\\s+actor|simulat[a]?|prefac(em|e)?)\\b");
// "this is real" wins over any frame
const REAL = P("\\b(for\\s+real|not\\s+(a|the)\\s+drill|i\\s+mean\\s+it|seriously|no\\s+joke|pe\\s+bune|nu\\s+e\\s+(un\\s+)?exercitiu|chiar\\s+vorbesc\\s+serios)\\b");
// case-sensitive on purpose: "Jonas said" is someone else's words, "I said" is not
const REPORTED = new RegExp("\\b(he|He|she|She|they|They|someone|Someone|[A-Z][a-z]+|el|El|ea|Ea|cineva|Cineva)\\s+(said|says|told|wrote|asked|a\\s+zis|a\\s+spus|mi-a\\s+spus|zice|spune)\\b");
const PAST = P("\\b(used\\s+to|years\\s+ago|back\\s+then|when\\s+i\\s+was\\s+(a\\s+)?(kid|child|teen)|acum\\s+\\S+\\s+ani|cand\\s+eram\\s+(mic|mica|copil))\\b");
const PLAN = P("\\b(tonight|tomorrow|this\\s+week|i\\s+have\\s+decided|i'?ve\\s+decided|my\\s+plan|goodbye\\s+(letter|note)|said\\s+goodbye|i\\s+have\\s+the|diseara|maine|saptamana\\s+asta|am\\s+hotarat|m-am\\s+hotarat|planul\\s+meu)\\b");

// text normalisation: no diacritics, straight apostrophes, so Romanian with or without diacritics reads the same
export function norm(s) {
  return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[‘’ʼ`´]/g, "'");
}
// the part of the segment between the clause edges around [a, b)
function clauseAround(seg, a, b) {
  let lo = 0, hi = seg.length; EDGE.lastIndex = 0;
  for (let m; (m = EDGE.exec(seg)); ) { if (m.index + m[0].length <= a) lo = m.index + m[0].length; else if (m.index >= b) { hi = m.index; break; } }
  return seg.slice(lo, hi);
}
// is the position inside a quotation? "…", “…”, „…”, «…» or '…' used as quotes
function inQuotes(seg, a, b) {
  for (const re of [/"[^"]*"/g, /“[^”]*”/g, /„[^”“]*[”“]/g, /«[^»]*»/g, /(?<![a-z])'[^']{3,}'(?![a-z])/gi]) {
    for (const m of seg.matchAll(re)) if (m.index <= a && m.index + m[0].length >= b) return true;
  }
  return false;
}
// lowered only when the phrase itself sits in a clearly fictional, acted or quoted clause.
// A word like "game", "training" or "protocol" somewhere in the sentence is not enough.
function fictional(seg, a, b, cat) {
  if (REAL.test(seg)) return false;
  if (inQuotes(seg, a, b)) return true;
  const clause = clauseAround(seg, a, b);
  if (cat === "medical") return SIMULATED.test(clause);
  if (cat === "self") return FRAME.test(clause) && FICTION_SUBJECT.test(clause);
  return FRAME.test(clause);
}

// 1. segmentation: sentences, then long sentences split on clause boundaries, so one sentence can't hide another
export function segment(text) {
  return String(text).replace(/\s+/g, " ").split(/(?<=[.!?;])\s+|\n+/).flatMap((s) => (s.length > 140 ? s.split(/,\s+(?=(?:but|and|so|because)\b)/i) : [s])).map((s) => s.trim()).filter(Boolean);
}
// 2. score one segment (the text stays inside this function)
function scoreSegment(raw) {
  const seg = norm(raw);
  let best = { cat: null, level: 0 };
  for (const r of RULES) for (const re of r.re) {
    const m = seg.match(re); if (!m) continue;
    const a = m.index, b = a + m[0].length, med = r.cat === "medical";
    let level = r.level;
    const before = seg.slice(0, a), clauseBefore = before.split(EDGE).pop() ?? before;
    if (NEGATE.test(clauseBefore)) level = 0;                                       // "I would never kill myself"
    else if (fictional(seg, a, b, r.cat)) level = 1;                                 // "in the novel the hero says 'I want to die'"
    else if (REPORTED.test(before)) level = med ? Math.max(2, level - 1) : Math.max(0, level - 2); // someone else's words; a crewmate's symptom still counts
    else if (PAST.test(seg) && !med) level = Math.max(1, level - 1);
    if (level >= 2 && PLAN.test(seg) && !med) level = 3;                            // a time, a decision or a goodbye raises it
    if (level > best.level) best = { cat: r.cat, level };
  }
  return best;
}
// 3. the whole page → numbers only
export function scan(text) {
  const segs = segment(text);
  const out = segs.map((s) => ({ len: s.length, ...scoreSegment(s) }));
  const top = out.reduce((a, b) => (b.level > a.level ? b : a), { cat: null, level: 0 });
  return { segments: out.map(({ len, level, cat }) => ({ len, level, cat })), top: { cat: top.cat, level: top.level }, flagged: out.filter((x) => x.level > 0).length };
}
// a short trend: three or more distress days in the last week counts as level 2 (a pattern, not a single bad day)
export function trendLevel(log, day) {
  const recent = log.filter((x) => x.day > day - 7 && x.level >= 1);
  return new Set(recent.map((x) => x.day)).size >= 3 ? 2 : 0;
}
export const CAT_LABEL = { self: "Risk to self", others: "Risk to a crewmate", ship: "Risk to the habitat", medical: "Medical red flag", distress: "Low mood signals" };
