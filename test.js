// node test.js で実行する
const assert = require("assert");
const S = require("./setlist.js");
let n = 0;
function t(name, fn) { fn(); n++; }

t("時刻が先頭", () => assert.deepStrictEqual(S.parseLine("12:34 夜に駆ける / YOASOBI"), { sec: 754, title: "夜に駆ける / YOASOBI" }));
t("時刻が末尾", () => assert.deepStrictEqual(S.parseLine("夜に駆ける - 1:02:03"), { sec: 3723, title: "夜に駆ける" }));
t("番号付き", () => assert.deepStrictEqual(S.parseLine("3. 5:00 曲"), { sec: 300, title: "曲" }));
t("番号付き(時刻が先)", () => assert.deepStrictEqual(S.parseLine("05:00 01. 曲"), { sec: 300, title: "曲" }));
t("分秒の表記", () => assert.strictEqual(S.parseLine("1h2m3s 曲").sec, 3723));
t("日本語の表記", () => assert.strictEqual(S.parseLine("曲 12分5秒").sec, 725));
t("曲名の数字を時刻にしない", () => assert.deepStrictEqual(S.parseLine("1分間の恋"), { sec: null, title: "1分間の恋" }));
t("全角スペース", () => assert.strictEqual(S.parseLine("　1:00　曲").title, "曲"));
t("空行", () => assert.strictEqual(S.parseLine("   "), null));
t("ずらし", () => {
  assert.strictEqual(S.parseOffset("-1:30"), -90);
  assert.strictEqual(S.parseOffset("+45"), 45);
  assert.strictEqual(S.parseOffset(""), 0);
  assert.strictEqual(S.parseOffset("abc"), null);
});

t("0:00 の行を足す", () => {
  const r = S.build("5:00 A\n10:00 B\n15:00 C");
  assert.strictEqual(r.text, "0:00 オープニング\n5:00 A\n10:00 B\n15:00 C");
  assert.ok(r.chapter.ok);
});
t("足さない設定", () => {
  const r = S.build("5:00 A\n10:00 B\n15:00 C", { opening: false });
  assert.ok(!r.chapter.ok);
});
t("1時間を超えたら全部 h:mm:ss", () => {
  const r = S.build("5:00 A\n1:05:00 B", { opening: false });
  assert.strictEqual(r.text, "0:05:00 A\n1:05:00 B");
});
t("ずらしを適用・前に出た行は外す", () => {
  const r = S.build("0:30 待機\n3:00 A\n6:00 B", { offset: -60 });
  assert.strictEqual(r.text, "0:00 オープニング\n2:00 A\n5:00 B");
  assert.strictEqual(r.problems[0].kind, "negative");
});
t("並べ替えて知らせる", () => {
  const r = S.build("6:00 B\n3:00 A");
  assert.strictEqual(r.items[0].title, "A");
  assert.ok(r.problems.some(p => p.kind === "order"));
});
t("10秒未満を知らせる", () => {
  const r = S.build("1:00 A\n1:05 B\n3:00 C");
  assert.ok(!r.chapter.ok);
});
t("重複と時刻なし", () => {
  const r = S.build("1:00 A\n2:00 a\nC");
  const kinds = r.problems.map(p => p.kind).sort();
  assert.deepStrictEqual(kinds, ["dup", "notime"]);
});
t("番号", () => {
  const r = S.build("1:00 A\n2:00 B", { numbering: true });
  assert.strictEqual(r.text, "0:00 オープニング\n1:00 01. A\n2:00 02. B");
});
console.log(n + " 件すべて通りました");
