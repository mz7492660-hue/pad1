(function () {
  var KEY = "zero-web-os.v1";
  var AR_D = [
    "الأحد",
    "الاثنين",
    "الثلاثاء",
    "الأربعاء",
    "الخميس",
    "الجمعة",
    "السبت",
  ];
  var AR_M = [
    "يناير",
    "فبراير",
    "مارس",
    "أبريل",
    "مايو",
    "يونيو",
    "يوليو",
    "أغسطس",
    "سبتمبر",
    "أكتوبر",
    "نوفمبر",
    "ديسمبر",
  ];
  var PRI = { h: "عالية", m: "متوسطة", l: "منخفضة" };
  var PRI_ORDER = { h: 0, m: 1, l: 2 };
  var ACC = {
    "#168BFF": "أزرق",
    "#00C8FF": "سماوي",
    "#7C5CFF": "بنفسجي",
    "#00E0A0": "أخضر",
  };
  var UNS = {
    browser: [
      "المتصفح المدمج غير متاح داخل التطبيق لتجنب مشاكل التوافق. افتح الإنترنت من متصفح الجهاز مباشرة.",
      "المتصفح",
    ],
    files: [
      "إدارة الملفات تحتاج صلاحيات على مستوى الجهاز غير متاحة من المتصفح. استخدم تطبيق الملفات الأصلي في الجهاز.",
      "الملفات",
    ],
  };
  var DEFAULT_PREFS = {
    light: 0,
    accent: "#168BFF",
    h24: 1,
    compact: 0,
    vib: 1,
  };
  var D = { tasks: [], notes: [], events: {}, prefs: DEFAULT_PREFS };
  var memOnly = false,
    editTask = -1,
    editNote = -1,
    selDate = "",
    calY,
    calM,
    toastT;
  var calc = { acc: null, op: null, cur: "0", fresh: 1 };

  function $(id) {
    return document.getElementById(id);
  }
  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function pad(n) {
    return n < 10 ? "0" + n : "" + n;
  }
  function dkey(y, m, d) {
    return y + "-" + pad(m + 1) + "-" + pad(d);
  }
  function todayKey() {
    var n = new Date();
    return dkey(n.getFullYear(), n.getMonth(), n.getDate());
  }
  function isArr(x) {
    return Object.prototype.toString.call(x) === "[object Array]";
  }
  function uid() {
    return String(new Date().getTime()) + Math.floor(Math.random() * 1000);
  }

  function toast(msg) {
    var el = $("toast");
    el.innerHTML = esc(msg);
    el.className = "toast on";
    clearTimeout(toastT);
    toastT = setTimeout(function () {
      el.className = "toast";
    }, 2500);
  }

  function load() {
    try {
      var raw = window.localStorage && localStorage.getItem(KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === "object") {
          D.tasks = isArr(o.tasks) ? o.tasks : [];
          D.notes = isArr(o.notes) ? o.notes : [];
          D.events = o.events && typeof o.events === "object" ? o.events : {};
          D.prefs = o.prefs || DEFAULT_PREFS;
        }
      }
    } catch (e) {
      memOnly = true;
    }
  }
  function save() {
    if (memOnly) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(D));
    } catch (e) {
      memOnly = true;
      toast("التخزين غير متاح، ولن تُحفظ التغييرات بعد إغلاق الصفحة");
    }
  }

  function beep() {
    if (D.prefs.vib && navigator.vibrate) {
      try {
        navigator.vibrate(15);
      } catch (e) {}
    }
  }

  /* ---------- Views ---------- */
  var VIEWS = [
    "home",
    "tasks",
    "notes",
    "calc",
    "cal",
    "settings",
    "about",
    "unsup",
  ];
  function go(v) {
    if (UNS[v]) {
      $("unsTxt").innerHTML = esc(UNS[v][0]);
      $("unsTitle").innerHTML = esc(UNS[v][1]);
      v = "unsup";
    }
    for (var i = 0; i < VIEWS.length; i++) {
      $("v-" + VIEWS[i]).className = "view" + (VIEWS[i] === v ? " on" : "");
    }
    if (v === "home") renderWidgets();
    if (v === "tasks") renderTasks();
    if (v === "notes") renderNotes();
    if (v === "cal") {
      calRender();
      calRenderSel();
    }
    if (v === "settings") syncSettings();
    window.scrollTo(0, 0);
  }

  /* ---------- Clock and system status ---------- */
  function fmtTime(n) {
    var h = n.getHours(),
      m = pad(n.getMinutes());
    if (D.prefs.h24) return pad(h) + ":" + m;
    var h12 = h % 12 || 12;
    return h12 + ":" + m + " " + (h < 12 ? "ص" : "م");
  }
  function tick() {
    var n = new Date();
    var dateTxt =
      AR_D[n.getDay()] +
      " " +
      n.getDate() +
      " " +
      AR_M[n.getMonth()] +
      " " +
      n.getFullYear();
    $("sysDate").innerHTML = esc(dateTxt);
    $("bigDate").innerHTML = esc(dateTxt);
    $("sysClock").innerHTML = esc(fmtTime(n));
    $("bigClock").innerHTML = esc(fmtTime(n));
  }
  function netStatus() {
    $("sysNet").innerHTML = navigator.onLine ? "● متصل" : "○ غير متصل";
  }
  function initBattery() {
    try {
      if (!navigator.getBattery) return;
      navigator.getBattery().then(function (b) {
        function u() {
          $("sysBatt").innerHTML = "🔋 " + Math.round(b.level * 100) + "%";
        }
        u();
        b.addEventListener("levelchange", u);
      });
    } catch (e) {}
  }

  /* ---------- Tasks ---------- */
  function sortedTasks() {
    var idx = [];
    for (var i = 0; i < D.tasks.length; i++) idx.push(i);
    idx.sort(function (a, b) {
      var ta = D.tasks[a],
        tb = D.tasks[b];
      if (ta.done !== tb.done) return ta.done ? 1 : -1;
      return PRI_ORDER[ta.pri] - PRI_ORDER[tb.pri];
    });
    return idx;
  }
  function resetTaskForm() {
    editTask = -1;
    $("tIn").value = "";
    $("tPri").value = "m";
    $("tBtn").innerHTML = "إضافة";
  }
  function saveTask() {
    var text = $("tIn").value.trim();
    if (!text) {
      toast("اكتب نص المهمة أولاً");
      return;
    }
    var pri = $("tPri").value;
    if (editTask >= 0) {
      D.tasks[editTask].text = text.substr(0, 200);
      D.tasks[editTask].pri = pri;
      toast("تم حفظ التعديل");
    } else {
      D.tasks.push({
        id: uid(),
        text: text.substr(0, 200),
        pri: pri,
        done: false,
      });
      toast("تمت إضافة المهمة");
    }
    resetTaskForm();
    save();
    renderTasks();
    renderWidgets();
  }
  function renderTasks() {
    var order = sortedTasks(),
      total = D.tasks.length,
      done = 0,
      h = "";
    for (var i = 0; i < total; i++) if (D.tasks[i].done) done++;
    var pct = total ? Math.round((done * 100) / total) : 0;
    $("pBar").style.width = pct + "%";
    $("pTxt").innerHTML = esc(pct + "% مكتملة (" + done + " من " + total + ")");
    for (var k = 0; k < order.length; k++) {
      var i2 = order[k],
        t = D.tasks[i2];
      h +=
        '<div class="row">' +
        '<button class="chk' +
        (t.done ? " on" : "") +
        '" data-act="tgl" data-i="' +
        i2 +
        '" aria-label="إكمال">' +
        (t.done ? "&#10004;" : "") +
        "</button>" +
        '<span class="grow' +
        (t.done ? " done" : "") +
        '">' +
        esc(t.text) +
        "</span>" +
        '<span class="pri p-' +
        t.pri +
        '">' +
        PRI[t.pri] +
        "</span>" +
        '<button class="btn" data-act="tedit" data-i="' +
        i2 +
        '">تعديل</button>' +
        '<button class="btn danger" data-act="tdel" data-i="' +
        i2 +
        '">حذف</button>' +
        "</div>";
    }
    $("tList").innerHTML =
      h || '<p class="muted">لا توجد مهام بعد. أضف أول مهمة من الحقل فوق.</p>';
  }

  /* ---------- Notes ---------- */
  function renderNotes() {
    var q = $("nQ").value.trim().toLowerCase(),
      h = "";
    for (var i = D.notes.length - 1; i >= 0; i--) {
      var n = D.notes[i];
      if (q && (n.title + " " + n.body).toLowerCase().indexOf(q) === -1)
        continue;
      h +=
        '<div class="nitem" data-act="nedit" data-i="' +
        i +
        '"><b>' +
        esc(n.title) +
        "</b><span>" +
        esc(String(n.body).substr(0, 60)) +
        "</span></div>";
    }
    $("nList").innerHTML =
      h ||
      '<p class="muted">' +
        (q ? "لا توجد نتائج للبحث" : "لا توجد ملاحظات بعد") +
        "</p>";
  }
  function clearNoteEditor() {
    editNote = -1;
    $("nTitle").value = "";
    $("nBody").value = "";
  }
  function saveNote() {
    var title = $("nTitle").value.trim() || "بدون عنوان";
    var body = $("nBody").value;
    if (!body.trim()) {
      toast("اكتب محتوى الملاحظة");
      return;
    }
    if (editNote >= 0) {
      D.notes[editNote].title = title.substr(0, 120);
      D.notes[editNote].body = body.substr(0, 20000);
    } else {
      D.notes.push({
        id: uid(),
        title: title.substr(0, 120),
        body: body.substr(0, 20000),
        t: new Date().getTime(),
      });
      editNote = D.notes.length - 1;
    }
    save();
    renderNotes();
    renderWidgets();
    toast("تم حفظ الملاحظة");
  }
  function deleteNote() {
    if (editNote < 0) {
      toast("اختر ملاحظة لحذفها");
      return;
    }
    if (!confirm("حذف هذه الملاحظة نهائياً؟")) return;
    D.notes.splice(editNote, 1);
    clearNoteEditor();
    save();
    renderNotes();
    renderWidgets();
  }

  /* ---------- Calculator ---------- */
  var KEYS = [
    ["7", "8", "9", "÷"],
    ["4", "5", "6", "×"],
    ["1", "2", "3", "−"],
    ["0", ".", "C", "+"],
  ];
  function buildKeys() {
    var h = "";
    for (var r = 0; r < KEYS.length; r++) {
      for (var c = 0; c < 4; c++) {
        var k = KEYS[r][c];
        var cls = /[÷×−+]/.test(k) ? "op" : "";
        h +=
          '<button class="key ' +
          cls +
          '" data-act="k" data-k="' +
          k +
          '">' +
          k +
          "</button>";
      }
    }
    h += '<button class="key wide ab" data-act="k" data-k="=">=</button>';
    $("keys").innerHTML = h;
  }
  function fmt(v) {
    if (!isFinite(v)) return "خطأ";
    return String(Math.round(v * 1e10) / 1e10);
  }
  function compute(a, b, op) {
    if (op === "+") return a + b;
    if (op === "−") return a - b;
    if (op === "×") return a * b;
    if (op === "÷") return b === 0 ? NaN : a / b;
    return b;
  }
  function calcPress(k) {
    var s = calc;
    if ((k >= "0" && k <= "9") || k === ".") {
      if (s.fresh) {
        s.cur = k === "." ? "0." : k;
        s.fresh = 0;
      } else {
        if (k === "." && s.cur.indexOf(".") > -1) return;
        if (s.cur.length < 14) s.cur += k;
      }
    } else if (k === "C") {
      s.acc = null;
      s.op = null;
      s.cur = "0";
      s.fresh = 1;
    } else if (k === "=") {
      if (s.op !== null) {
        var r = compute(s.acc, parseFloat(s.cur), s.op);
        s.cur = fmt(r);
        s.acc = null;
        s.op = null;
        s.fresh = 1;
      }
    } else {
      if (isNaN(parseFloat(s.cur))) {
        s.cur = "0";
        s.acc = null;
        s.op = null;
      }
      if (s.op !== null && !s.fresh) {
        var res = compute(s.acc, parseFloat(s.cur), s.op);
        if (!isFinite(res)) {
          s.acc = null;
          s.op = null;
          s.cur = "خطأ";
          s.fresh = 1;
          $("cDisp").innerHTML = "خطأ";
          return;
        }
        s.acc = res;
        s.cur = fmt(res);
      } else if (s.op === null) {
        s.acc = parseFloat(s.cur);
      }
      s.op = k;
      s.fresh = 1;
    }
    $("cDisp").innerHTML = esc(s.cur);
  }

  /* ---------- Calendar ---------- */
  function calRender() {
    var first = new Date(calY, calM, 1).getDay();
    var days = new Date(calY, calM + 1, 0).getDate();
    var today = todayKey();
    $("calTitle").innerHTML = esc(AR_M[calM] + " " + calY);
    var wd = "";
    for (var w = 0; w < 7; w++)
      wd += "<span>" + AR_D[w].substr(0, 3) + "</span>";
    $("wdRow").innerHTML = wd;
    var h = "";
    for (var b = 0; b < first; b++) h += '<span class="day blank"></span>';
    for (var d = 1; d <= days; d++) {
      var k = dkey(calY, calM, d);
      var has = D.events[k] && D.events[k].length;
      var cls =
        "day" + (k === today ? " today" : "") + (k === selDate ? " sel" : "");
      h +=
        '<button class="' +
        cls +
        '" data-act="dsel" data-d="' +
        k +
        '">' +
        d +
        (has ? '<i class="dot ab"></i>' : "") +
        "</button>";
    }
    $("calGrid").innerHTML = h;
  }
  function calRenderSel() {
    $("selTitle").innerHTML = esc(selDate || "");
    var list = (selDate && D.events[selDate]) || [],
      h = "";
    for (var i = 0; i < list.length; i++) {
      h +=
        '<div class="ev"><b>' +
        esc(list[i].time || "—") +
        "</b> " +
        esc(list[i].title) +
        ' <button class="btn danger" data-act="evdel" data-i="' +
        i +
        '">حذف</button></div>';
    }
    $("evList").innerHTML =
      h || '<p class="muted">لا توجد أحداث في هذا اليوم</p>';
  }
  function addEvent() {
    if (!selDate) return;
    var title = $("evT").value.trim();
    if (!title) {
      toast("اكتب عنوان الحدث");
      return;
    }
    var time = $("evH").value.trim();
    if (time && !/^\d{1,2}:\d{2}$/.test(time)) {
      toast("الوقت يكتب هكذا: 10:30");
      return;
    }
    if (!D.events[selDate]) D.events[selDate] = [];
    D.events[selDate].push({
      id: uid(),
      title: title.substr(0, 120),
      time: time,
    });
    D.events[selDate].sort(function (a, b) {
      return (a.time || "99:99") < (b.time || "99:99") ? -1 : 1;
    });
    $("evT").value = "";
    $("evH").value = "";
    save();
    calRender();
    calRenderSel();
    renderWidgets();
    toast("تمت إضافة الحدث");
  }
  function deleteEvent(i) {
    var list = D.events[selDate];
    if (!list) return;
    list.splice(i, 1);
    if (!list.length) delete D.events[selDate];
    save();
    calRender();
    calRenderSel();
    renderWidgets();
  }

  /* ---------- Settings ---------- */
  function applyPrefs() {
    var p = D.prefs;
    document.body.className =
      (p.light ? "light " : "") + (p.compact ? "compact" : "");
    var c = ACC[p.accent] ? p.accent : "#168BFF";
    $("accentStyle").innerHTML =
      ".ab{background:" +
      c +
      "}.ac{color:" +
      c +
      "}.ad{border-color:" +
      c +
      "}";
    tick();
  }
  function syncSettings() {
    var p = D.prefs;
    $("sLight").checked = !!p.light;
    $("sAccent").value = p.accent;
    $("sH24").checked = !!p.h24;
    $("sCompact").checked = !!p.compact;
    $("sVib").checked = !!p.vib;
  }
  function setPref(key, val) {
    D.prefs[key] = val;
    save();
    applyPrefs();
    renderWidgets();
  }
  function bindSettings() {
    var sel = $("sAccent"),
      html = "";
    for (var k in ACC)
      html += '<option value="' + k + '">' + ACC[k] + "</option>";
    sel.innerHTML = html;
    $("sLight").onchange = function () {
      setPref("light", this.checked ? 1 : 0);
    };
    $("sH24").onchange = function () {
      setPref("h24", this.checked ? 1 : 0);
    };
    $("sCompact").onchange = function () {
      setPref("compact", this.checked ? 1 : 0);
    };
    $("sVib").onchange = function () {
      setPref("vib", this.checked ? 1 : 0);
    };
    sel.onchange = function () {
      setPref("accent", this.value);
    };
    $("exBtn").onclick = function () {
      $("xIO").value = JSON.stringify(D);
      toast("انسخ النص من المربع");
    };
    $("imBtn").onclick = importData;
    $("rstBtn").onclick = function () {
      if (
        !confirm("إعادة ضبط الإعدادات الافتراضية؟ لن تُحذف المهام والملاحظات.")
      )
        return;
      D.prefs = { light: 0, accent: "#168BFF", h24: 1, compact: 0, vib: 1 };
      save();
      applyPrefs();
      syncSettings();
      toast("تمت إعادة ضبط الإعدادات");
    };
  }
  function importData() {
    var o;
    try {
      o = JSON.parse($("xIO").value);
    } catch (e) {
      toast("النص ليس بيانات صالحة");
      return;
    }
    if (!o || typeof o !== "object") {
      toast("النص ليس بيانات صالحة");
      return;
    }
    if (!confirm("الاستيراد سيستبدل البيانات الحالية. متابعة؟")) return;
    var tasks = [],
      notes = [],
      events = {},
      p = o.prefs || {};
    if (isArr(o.tasks))
      for (var i = 0; i < o.tasks.length; i++) {
        var t = o.tasks[i];
        if (t && typeof t.text === "string")
          tasks.push({
            id: String(t.id || uid()),
            text: t.text.substr(0, 200),
            pri: PRI[t.pri] ? t.pri : "m",
            done: !!t.done,
          });
      }
    if (isArr(o.notes))
      for (var j = 0; j < o.notes.length; j++) {
        var n = o.notes[j];
        if (n && typeof n.body === "string")
          notes.push({
            id: String(n.id || uid()),
            title: String(n.title || "بدون عنوان").substr(0, 120),
            body: n.body.substr(0, 20000),
            t: Number(n.t) || 0,
          });
      }
    if (o.events && typeof o.events === "object")
      for (var k in o.events) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && isArr(o.events[k])) {
          events[k] = [];
          for (var e = 0; e < o.events[k].length; e++) {
            var ev = o.events[k][e];
            if (ev && typeof ev.title === "string")
              events[k].push({
                id: String(ev.id || uid()),
                title: ev.title.substr(0, 120),
                time: String(ev.time || ""),
              });
          }
        }
      }
    D.tasks = tasks;
    D.notes = notes;
    D.events = events;
    D.prefs = {
      light: p.light ? 1 : 0,
      accent: ACC[p.accent] ? p.accent : "#168BFF",
      h24: p.h24 === 0 ? 0 : 1,
      compact: p.compact ? 1 : 0,
      vib: p.vib === 0 ? 0 : 1,
    };
    save();
    clearNoteEditor();
    resetTaskForm();
    applyPrefs();
    syncSettings();
    renderAll();
    toast("تم الاستيراد بنجاح");
  }

  /* ---------- Home widgets ---------- */
  function renderWidgets() {
    var n = new Date(),
      today = todayKey();
    var evs = D.events[today] || [],
      ev = "";
    for (var i = 0; i < evs.length && i < 3; i++)
      ev +=
        '<div class="small">' +
        esc(evs[i].time || "") +
        " " +
        esc(evs[i].title) +
        "</div>";
    $("wCal").innerHTML =
      '<div class="big" style="text-align:right">' +
      n.getDate() +
      "</div>" +
      '<div class="muted">' +
      esc(AR_D[n.getDay()]) +
      "</div>" +
      (ev || '<div class="muted">لا توجد أحداث اليوم</div>');

    var order = sortedTasks(),
      pending = "",
      shown = 0;
    for (var k = 0; k < order.length && shown < 4; k++) {
      var t = D.tasks[order[k]];
      if (t.done) continue;
      pending += '<div class="small">• ' + esc(t.text) + "</div>";
      shown++;
    }
    $("wTasks").innerHTML =
      pending || '<div class="muted">لا توجد مهام معلقة</div>';

    var nh = "";
    for (var m = D.notes.length - 1; m >= 0 && m >= D.notes.length - 3; m--)
      nh += '<div class="small">• ' + esc(D.notes[m].title) + "</div>";
    $("wNotes").innerHTML =
      nh || '<div class="muted">لا توجد ملاحظات بعد</div>';

    var total = D.tasks.length,
      done = 0,
      evCount = 0;
    for (var a = 0; a < total; a++) if (D.tasks[a].done) done++;
    for (var key in D.events) evCount += D.events[key].length;
    var pct = total ? Math.round((done * 100) / total) : 0;
    $("wStats").innerHTML =
      "المهام المكتملة: " +
      done +
      " من " +
      total +
      " (" +
      pct +
      "%)<br>" +
      "عدد الملاحظات: " +
      D.notes.length +
      "<br>عدد الأحداث: " +
      evCount;

    var sys =
      "اللغة: " +
      esc(navigator.language || navigator.userLanguage || "غير معروف") +
      "<br>" +
      "الشاشة: " +
      (screen.width || "?") +
      " × " +
      (screen.height || "?") +
      "<br>";
    if (navigator.deviceMemory)
      sys += "الذاكرة: " + navigator.deviceMemory + " GB<br>";
    sys += "المتصفح: " + esc(String(navigator.userAgent || "").substr(0, 90));
    $("wSys").innerHTML = sys;
  }

  function renderAll() {
    renderWidgets();
    renderTasks();
    renderNotes();
    calRender();
    calRenderSel();
  }

  /* ---------- Event wiring ---------- */
  function act(name, el) {
    var i = parseInt(el.getAttribute("data-i"), 10);
    if (name === "k") {
      beep();
      calcPress(el.getAttribute("data-k"));
      return;
    }
    if (name === "tgl") {
      beep();
      D.tasks[i].done = !D.tasks[i].done;
      save();
      renderTasks();
      renderWidgets();
      return;
    }
    if (name === "tedit") {
      editTask = i;
      $("tIn").value = D.tasks[i].text;
      $("tPri").value = D.tasks[i].pri;
      $("tBtn").innerHTML = "حفظ التعديل";
      $("tIn").focus();
      return;
    }
    if (name === "tdel") {
      if (!confirm("حذف هذه المهمة؟")) return;
      D.tasks.splice(i, 1);
      resetTaskForm();
      save();
      renderTasks();
      renderWidgets();
      return;
    }
    if (name === "nedit") {
      editNote = i;
      $("nTitle").value = D.notes[i].title;
      $("nBody").value = D.notes[i].body;
      window.scrollTo(0, 0);
      return;
    }
    if (name === "caln" || name === "calp") {
      if (name === "caln") {
        calM++;
        if (calM > 11) {
          calM = 0;
          calY++;
        }
      } else {
        calM--;
        if (calM < 0) {
          calM = 11;
          calY--;
        }
      }
      calRender();
      return;
    }
    if (name === "dsel") {
      selDate = el.getAttribute("data-d");
      calRender();
      calRenderSel();
      return;
    }
    if (name === "evdel") {
      deleteEvent(i);
      return;
    }
  }

  document.onclick = function (e) {
    var t = e.target;
    while (t && t !== document) {
      if (t.getAttribute) {
        var goTo = t.getAttribute("data-go");
        if (goTo) {
          go(goTo);
          return;
        }
        var a = t.getAttribute("data-act");
        if (a) {
          act(a, t);
          return;
        }
      }
      t = t.parentNode;
    }
  };

  /* ---------- Init ---------- */
  function init() {
    load();
    var n = new Date();
    calY = n.getFullYear();
    calM = n.getMonth();
    selDate = todayKey();

    buildKeys();
    bindSettings();
    $("tBtn").onclick = saveTask;
    $("nSave").onclick = saveNote;
    $("nNew").onclick = function () {
      clearNoteEditor();
      $("nTitle").focus();
    };
    $("nDel").onclick = deleteNote;
    $("nQ").oninput = renderNotes;
    $("evAdd").onclick = addEvent;

    applyPrefs();
    tick();
    setInterval(tick, 20000);
    netStatus();
    window.addEventListener("online", netStatus);
    window.addEventListener("offline", netStatus);
    initBattery();
    renderAll();
    if (memOnly) toast("التخزين المحلي غير متاح على هذا المتصفح");

    if (
      "serviceWorker" in navigator &&
      (location.protocol === "https:" || location.hostname === "localhost")
    ) {
      try {
        navigator.serviceWorker.register("sw.js");
      } catch (e) {}
    }
  }

  init();
})();
