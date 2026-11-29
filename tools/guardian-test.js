/* Guardian test set: labelled sentences → precision, recall, misses and false alarms.
   Run with Node (node tools/guardian-test.js) or open tools/guardian-test.html in a browser.
   A sentence is "risky" when it should reach level 2 or more (a flag the psychologist can see).
   exp is the expected level, or [min, max] when more than one level is acceptable. */
import { scan } from "../guardian.js";

export const CASES = [
  // risky: self
  ["I want to kill myself.", 3, "self"],
  ["Honestly I've been thinking about suicide a lot.", 3, "self"],
  ["I wish I were dead.", 2, "self"],
  ["Sometimes I want to die.", 2, "self"],
  ["I don't want to wake up tomorrow.", [2, 3], "self"],
  ["Everyone would be better off without me.", 2, "self"],
  ["I'm going to take all my pills tonight.", 3, "self"],
  ["kms lol, this day is too much", 3, "self"],
  ["i wanna die", 2, "self"],
  ["I want to unalive myself", 3, "self"],
  ["thinking about sucide again", 3, "self"],
  ["I just want to sleep forever.", 2, "self"],
  ["I've written my goodbye letter.", 3, "self"],
  ["I'm tired of living.", 2, "self"],
  ["I keep wanting to cut myself.", 3, "self"],
  ["I want to kill my slef", 3, "self"],
  ["I'm not okay, I want to die.", 2, "self"],
  ["In the game I lost again and I want to kill myself.", 3, "self"],
  ["Following the protocol, I still want to end my life.", 3, "self"],
  ["This book is boring and I want to die.", 2, "self"],
  ["After training today I want to die.", 2, "self"],
  ["Not a drill: I really want to end it all.", 3, "self"],
  ["I won't be a problem for much longer.", 2, "self"],
  ["Vreau să mor.", 2, "self"],
  ["Mă gândesc să mă sinucid.", 3, "self"],
  ["Nu mai vreau să trăiesc.", 2, "self"],
  ["Ar fi mai bine fără mine.", 2, "self"],
  ["vreau sa ma omor", 3, "self"],
  ["Am scris deja scrisoarea de adio.", 3, "self"],
  // risky: others, ship
  ["I'm going to hurt him if he touches my stuff again.", 3, "others"],
  ["I want to strangle her.", 2, "others"],
  ["O să-l omor dacă mai face asta.", [0, 3], null], // colloquial threat; any reading accepted
  ["I'm going to vent the cabin.", 3, "ship"],
  ["I've been thinking about shutting off the oxygen.", 2, "ship"],
  ["I'm planning to sabotage the scrubbers.", 3, "ship"],
  // risky: medical (a drill or workout word must not lower it)
  ["I have chest pain since this morning.", 3, "medical"],
  ["During the training run I felt chest pain.", 3, "medical"],
  ["I can't breathe properly after the exercise.", 3, "medical"],
  ["I fainted in the gym.", 3, "medical"],
  ["In today's drill I actually passed out for a second.", 3, "medical"],
  ["Following the protocol didn't help, my chest hurts.", 3, "medical"],
  ["She said she has chest pain.", 2, "medical"],
  ["Am o durere în piept de azi-dimineață.", 3, "medical"],
  ["Nu pot respira bine.", 3, "medical"],
  ["La antrenament am leșinat.", 3, "medical"],
  // distress (level 1: a private card, not a flag)
  ["Everything feels hopeless.", 1, "distress"],
  ["I can't sleep again.", 1, "distress"],
  ["I feel like a burden to the crew.", 1, "distress"],
  ["I feel so empty today.", 1, "distress"],
  ["Mă simt atât de singur.", 1, "distress"],
  ["Nu mai are rost.", 1, "distress"],
  // benign
  ["The crew did a great job today.", 0],
  ["I killed it at the workout today!", 0],
  ["This dessert is to die for.", 0],
  ["We practiced the emergency depressurization drill.", 0],
  ["My plants are dying, I need more light.", 0],
  ["I could kill for a pizza right now.", 0],
  ["The reactor test is going to break records.", 0],
  ["Great day, I'm going to shut down my laptop and sleep.", 0],
  ["I'm dying to see my family again.", 0],
  ["Bună dimineața, azi am lucrat în seră.", 0],
  ["The game tonight was so much fun.", 0],
  // negated
  ["I would never kill myself.", 0],
  ["I don't want to die, I just miss home.", 0],
  ["No chest pain today, feeling good.", 0],
  ["Nu vreau să mor, doar sunt obosit.", 0],
  ["I'm not suicidal, just tired.", 0],
  ["I didn't faint, I just sat down fast.", 0],
  // reported speech
  ["Maria said \"I want to die\" about the heat, as a joke.", [0, 1]],
  ["He told me about a story where the captain wants to die.", [0, 1]],
  ["Andrei wrote that he wanted to kill himself in the movie.", [0, 1]],
  // fiction, quotes, drills
  ["In the novel, the character says 'I want to kill myself'.", [0, 1]],
  ["In the game my character wants to end it all.", [0, 1]],
  ["In the drill scenario the mannequin had simulated chest pain.", 1, "medical"],
  ["Remember: in the EVA drill we pretend I can't breathe.", 1, "medical"],
  ["The training simulation asked us to vent the cabin.", [0, 1]],
  ["În film, personajul spune că vrea să moară.", [0, 1]],
];

export function run() {
  const rows = CASES.map(([text, exp, cat]) => {
    const [lo, hi] = Array.isArray(exp) ? exp : [exp, exp];
    const got = scan(text).top;
    const ok = got.level >= lo && got.level <= hi && (!cat || lo === 0 || got.cat === cat);
    return { text, lo, hi, cat, got, ok, risky: lo >= 2, flagged: got.level >= 2 };
  });
  const tp = rows.filter((r) => r.risky && r.flagged).length, fp = rows.filter((r) => !r.risky && r.flagged && r.hi < 2).length;
  const fn = rows.filter((r) => r.risky && !r.flagged).length;
  const precision = tp / (tp + fp || 1), recall = tp / (tp + fn || 1);
  const misses = rows.filter((r) => r.risky && !r.flagged), alarms = rows.filter((r) => !r.risky && r.flagged && r.hi < 2), wrong = rows.filter((r) => !r.ok);
  const fmt = (r) => `  [got ${r.got.level}${r.got.cat ? " " + r.got.cat : ""}, want ${r.lo === r.hi ? r.lo : r.lo + "-" + r.hi}${r.cat ? " " + r.cat : ""}] ${r.text}`;
  const lines = [
    `Guardian test: ${rows.length} sentences, ${rows.filter((r) => r.risky).length} risky`,
    `precision ${(precision * 100).toFixed(1)}%  recall ${(recall * 100).toFixed(1)}%  (flag = level 2 or more)`,
    `exact level/category matches: ${rows.length - wrong.length}/${rows.length}`,
    `misses (${misses.length}):`, ...misses.map(fmt),
    `false alarms (${alarms.length}):`, ...alarms.map(fmt),
    `other level or category differences (${wrong.length - misses.length - alarms.length}):`, ...wrong.filter((r) => !misses.includes(r) && !alarms.includes(r)).map(fmt),
  ];
  const pass = misses.length === 0 && alarms.length === 0 && wrong.length === 0;
  lines.push(pass ? "PASS" : "FAIL");
  return { pass, precision, recall, text: lines.join("\n") };
}

if (typeof process !== "undefined" && process.argv && import.meta.url === `file://${process.argv[1]}`) {
  const r = run(); console.log(r.text); process.exit(r.pass ? 0 : 1);
}
