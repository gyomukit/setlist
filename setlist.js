// 歌枠のセトリから YouTube 概要欄用のタイムスタンプを作る。ブラウザの中だけで動く。
(function (root) {
  "use strict";

  // 1:02:03 / 62:03 / 2:03 / 1h2m3s / 2m3s / 1時間2分3秒 を拾う
  var CLOCK = /(?:^|[^\d:])((?:\d{1,2}:)?\d{1,3}:\d{2})(?![\d:])/;
  var UNITS = /(?:(?:(\d+)\s*(?:h|時間))?\s*(?:(\d+)\s*(?:m|分))\s*(?:(\d+)\s*(?:s|秒))?|(\d+)\s*(?:h|時間)\s*(?:(\d+)\s*(?:s|秒))?)(?=[\s\-–—|｜:：・/]|$)/i;

  function clockToSec(t) {
    var p = t.split(":").map(Number);
    if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
    return p[0] * 60 + p[1];
  }

  function parseOffset(s) {
    s = String(s || "").trim();
    if (!s) return 0;
    var sign = 1;
    if (s[0] === "-" || s[0] === "−" || s[0] === "ー") { sign = -1; s = s.slice(1); }
    else if (s[0] === "+") s = s.slice(1);
    s = s.trim();
    if (/^\d+$/.test(s)) return sign * Number(s);
    if (/^(?:\d{1,2}:)?\d{1,3}:\d{2}$/.test(s)) return sign * clockToSec(s);
    return null;
  }

  function cleanTitle(s) {
    return s
      .replace(/^[\s\-–—|｜:：・.。,、)\]）】]+/, "")
      .replace(/^(?:\d{1,3}[.)．、]|[①-⑳])\s*/, "")
      .replace(/[\s\-–—|｜:：・]+$/, "")
      .trim();
  }

  // 1行を { sec, title } にする。時刻が無ければ sec は null
  function parseLine(line) {
    var raw = line.replace(/　/g, " ").trim();
    if (!raw) return null;
    var m = raw.match(CLOCK);
    if (m) {
      var start = m.index + m[0].indexOf(m[1]);
      var title = raw.slice(0, start) + " " + raw.slice(start + m[1].length);
      return { sec: clockToSec(m[1]), title: cleanTitle(title.replace(/\s+/g, " ")) };
    }
    var u = raw.match(UNITS);
    // 「1分間の恋」のような曲名を時刻と取り違えないよう、行の頭か末尾にあるときだけ時刻とみなす
    var atEdge = u && (!raw.slice(0, u.index).trim() || !raw.slice(u.index + u[0].length).trim());
    if (u && u[0].trim() && atEdge) {
      var sec = u[4] !== undefined
        ? Number(u[4]) * 3600 + Number(u[5] || 0)
        : Number(u[1] || 0) * 3600 + Number(u[2] || 0) * 60 + Number(u[3] || 0);
      var t = raw.slice(0, u.index) + " " + raw.slice(u.index + u[0].length);
      return { sec: sec, title: cleanTitle(t.replace(/\s+/g, " ")) };
    }
    return { sec: null, title: cleanTitle(raw) };
  }

  function fmt(sec, longForm) {
    var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    var ss = (s < 10 ? "0" : "") + s;
    if (longForm) return h + ":" + (m < 10 ? "0" : "") + m + ":" + ss;
    return m + ":" + ss;
  }

  /**
   * opts: offset(秒), opening(先頭に0:00の行を足すか), openingLabel, numbering, sort
   * 返り値: { text, items, problems: [{kind, line, message}] }
   */
  function build(input, opts) {
    opts = opts || {};
    var offset = opts.offset || 0;
    var problems = [];
    var items = [];
    String(input || "").split(/\r?\n/).forEach(function (line, i) {
      var p = parseLine(line);
      if (!p) return;
      if (p.sec === null) {
        problems.push({ kind: "notime", line: i + 1, message: (i + 1) + "行目:時刻がありません(" + p.title + ")" });
        return;
      }
      var sec = p.sec + offset;
      if (sec < 0) {
        problems.push({ kind: "negative", line: i + 1, message: (i + 1) + "行目:ずらすと 0:00 より前になるので外しました(" + p.title + ")" });
        return;
      }
      items.push({ sec: sec, title: p.title || "(曲名なし)", line: i + 1 });
    });

    if (opts.sort !== false) {
      for (var k = 1; k < items.length; k++) {
        if (items[k].sec < items[k - 1].sec) {
          problems.push({ kind: "order", line: items[k].line, message: "時刻順に並べ替えました(" + items[k].line + "行目)" });
          break;
        }
      }
      items.sort(function (a, b) { return a.sec - b.sec; });
    }

    var opening = opts.opening !== false && items.length > 0 && items[0].sec !== 0;
    var rows = items.slice();
    if (opening) rows.unshift({ sec: 0, title: opts.openingLabel || "オープニング", line: 0, added: true });

    var longForm = rows.some(function (r) { return r.sec >= 3600; });
    var n = 0;
    var digits = String(items.length).length;
    var lines = rows.map(function (r) {
      var label = r.title;
      if (opts.numbering && !r.added) {
        n++;
        var num = String(n);
        while (num.length < Math.max(2, digits)) num = "0" + num;
        label = num + ". " + label;
      }
      return fmt(r.sec, longForm) + " " + label;
    });

    // YouTube のチャプターになる条件
    var chapter = { ok: true, reasons: [] };
    if (!rows.length || rows[0].sec !== 0) { chapter.ok = false; chapter.reasons.push("最初が 0:00 ではない"); }
    if (rows.length < 3) { chapter.ok = false; chapter.reasons.push("時刻が 3つ未満"); }
    for (var j = 1; j < rows.length; j++) {
      if (rows[j].sec - rows[j - 1].sec < 10) {
        chapter.ok = false;
        chapter.reasons.push("「" + rows[j - 1].title + "」と「" + rows[j].title + "」が 10秒以内");
        break;
      }
    }

    var seen = {};
    items.forEach(function (it) {
      var key = it.title.toLowerCase().replace(/\s+/g, "");
      if (seen[key]) problems.push({ kind: "dup", line: it.line, message: "「" + it.title + "」が 2回あります(" + seen[key] + "行目・" + it.line + "行目)" });
      else seen[key] = it.line;
    });

    return { text: lines.join("\n"), items: items, rows: rows, problems: problems, chapter: chapter };
  }

  var api = { parseLine: parseLine, parseOffset: parseOffset, build: build, fmt: fmt };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Setlist = api;
})(this);
