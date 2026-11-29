/* Tests for features/baseline.js and the drift rules used by cognition, the twin and the crew.
   node tools/baseline-test.js, or tools/test.html?t=baseline-test.js */
import { baseline, drift } from "../features/baseline.js";

export function run() {
  const out = [], fails = [];
  const check = (name, ok, extra = "") => { out.push(`  ${ok ? "ok  " : "FAIL"} ${name}${extra ? " · " + extra : ""}`); if (!ok) fails.push(name); };
  const ser = (a, pre = 0) => a.map((v, i) => ({ v, pre: i < pre }));

  check("no baseline before 3 sessions", baseline(ser([300, 310])) === null);
  check("drift not ready before 3 sessions", drift(ser([300, 310]), { dir: -1 }).ready === false && drift(ser([300, 310]), { dir: -1 }).need === 1);
  const b = baseline(ser([280, 290, 285, 400, 410], 3));
  check("pre-flight sessions are the baseline", b && Math.round(b.mean) === 285 && b.n === 3);
  check("spread has a floor (5% of the mean)", baseline(ser([100, 100, 100])).sd === 5);

  const steady = drift(ser([280, 285, 290, 284, 288, 281, 286]), { dir: -1, minSd: 15 });
  check("steady reaction times: level 0", steady.level === 0, `z ${steady.adverse.toFixed(2)}`);
  const slow = drift(ser([280, 285, 290, 330, 345, 360, 370]), { dir: -1, minSd: 15 });
  check("slower reaction times (lower is better): level 2", slow.level === 2, `z ${slow.adverse.toFixed(2)}`);
  const fast = drift(ser([280, 285, 290, 240, 230, 225, 220]), { dir: -1, minSd: 15 });
  check("faster reaction times are not adverse", fast.level === 0 && fast.adverse < 0);
  const acc = drift(ser([90, 92, 88, 70, 65, 60]), { dir: 1, minSd: 6 });
  check("falling accuracy (higher is better): flagged", acc.level >= 1, `z ${acc.adverse.toFixed(2)}`);
  const one = drift(ser([90, 92, 88, 40, 91, 90, 92]), { dir: 1, minSd: 6 });
  check("one bad day then normal: no flag at the end (EWMA)", one.level === 0, `z ${one.adverse.toFixed(2)}`);
  const both = drift(ser([16, 15, 17, 26, 27, 28]), { dir: 0, minSd: 2 });
  check("risk taking: a change either way counts", both.level >= 1 && drift(ser([16, 15, 17, 6, 5, 5]), { dir: 0, minSd: 2 }).level >= 1);
  const creep = drift(ser([100, 100, 100, 90, 90, 90, 90, 90, 90, 90, 90]), { dir: 1, minSd: 4 });
  check("a steady 'watch' level for 3+ sessions becomes 'act'", creep.level === 2 && creep.streak >= 3, `streak ${creep.streak}`);

  const pass = !fails.length;
  return { pass, text: ["Baseline & drift test", ...out, pass ? "PASS" : `FAIL (${fails.length})`].join("\n") };
}
if (typeof process !== "undefined" && process.argv && import.meta.url === `file://${process.argv[1]}`) { const r = run(); console.log(r.text); process.exit(r.pass ? 0 : 1); }
