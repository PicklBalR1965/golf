(function () {
  var canvas = document.getElementById("game");
  var screens = {
    title: document.getElementById("screen-title"),
    mini: document.getElementById("screen-mini"),
    range: document.getElementById("screen-range"),
    hole: document.getElementById("screen-hole"),
    card: document.getElementById("screen-card"),
    rangeEnd: document.getElementById("screen-range-end")
  };
  var hud = document.getElementById("hud");
  var hint = document.getElementById("hint");
  var meters = document.getElementById("meters");
  var toastEl = document.getElementById("toast");
  var muteBtn = document.getElementById("btn-mute");
  var mode = "title";
  var last = 0;
  var toastTimer = 0;
  var rangeLevel = localStorage.getItem("ccg-level") || "easy";
  var rangeMode = "bucket";

  MiniGolf.bind(canvas);
  DrivingRange.bind(canvas);

  function show(name) {
    Object.keys(screens).forEach(function (k) {
      screens[k].classList.toggle("show", k === name);
    });
  }

  function toast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    toastTimer = (ms || 1400) / 1000;
  }

  function bestMini() {
    var v = localStorage.getItem("ccg-mini-best");
    return v ? Number(v) : null;
  }

  function bestRange() {
    var v = localStorage.getItem("ccg-range-best");
    return v ? Number(v) : null;
  }

  function refreshBests() {
    var m = bestMini();
    var r = bestRange();
    document.getElementById("best-mini").textContent = m ? "Best mini golf: " + m : "Best mini golf: —";
    document.getElementById("best-range").textContent = r ? "Best bucket: " + r : "Best bucket: —";
    document.getElementById("title-best").textContent =
      (m ? "Mini golf best " + m : "No mini golf round yet") +
      " · " +
      (r ? "Range best " + r : "No bucket yet");
  }

  function setMuteIcon() {
    muteBtn.textContent = CampAudio.isMuted() ? "🔇" : "🔊";
  }

  function goTitle() {
    mode = "title";
    MiniGolf.stop();
    DrivingRange.stop();
    hud.classList.remove("show");
    hint.classList.remove("show");
    meters.classList.remove("show");
    document.getElementById("bottom-bar").classList.remove("show");
    toastEl.classList.remove("show");
    toastTimer = 0;
    refreshBests();
    show("title");
  }

  function startMini() {
    CampAudio.unlock();
    CampAudio.click();
    mode = "mini";
    show("");
    hud.classList.add("show");
    hint.classList.add("show");
    hint.classList.remove("above");
    hint.textContent = helpText();
    meters.classList.remove("show");
    MiniGolf.resize();
    MiniGolf.start({
      onHoleEnd: onHoleEnd,
      onCourseEnd: onCourseEnd
    });
    updateHud();
  }

  GOALS.setup({ key: "ccg-goals", list: [
    { id: "ace", name: "Hole in one", tip: "Sink a mini golf ball in one putt." },
    { id: "light", name: "Light the way", tip: "Finish the Lighthouse hole in 3 or less." },
    { id: "well", name: "Make a wish", tip: "Finish the Wishing Well hole in 3 or less." },
    { id: "nine", name: "Full round", tip: "Play all 9 mini golf holes." },
    { id: "under", name: "Birdie time", tip: "Beat par on 3 holes in one round." },
    { id: "par", name: "Par player", tip: "Finish all 9 holes at par or better." },
    { id: "canoe", name: "Canoe clanger", tip: "Hit the red canoe on the range." },
    { id: "far", name: "Big drive", tip: "Hit a ball 100 yards." },
    { id: "row", name: "Hot streak", tip: "Hit 5 targets in a row." },
    { id: "all", name: "Seen it, hit it", tip: "Hit all 7 range targets. They add up over time." },
    { id: "bucket", name: "Bucket boss", tip: "Score 1000 in one bucket." },
    { id: "hard", name: "Tough shot", tip: "Hit the 100 sign on Hard." }
  ] });
  var birdies = 0, inRow = 0;

  function onHoleEnd(res) {
    if (res.hole === 1) birdies = 0;
    if (!res.pickup) {
      if (res.ace) GOALS.win("ace");
      if (res.hole === 3 && res.strokes <= 3) GOALS.win("light");
      if (res.hole === 7 && res.strokes <= 3) GOALS.win("well");
      if (res.strokes < res.par && ++birdies >= 3) GOALS.win("under");
    }
    updateHud();
    toast(MiniGolf.message(), res.ace ? 2000 : 1400);
    document.getElementById("hole-title").textContent = res.ace ? "Hole in one!" : "Hole " + res.hole + " done";
    document.getElementById("hole-detail").textContent =
      res.name + " · " + res.strokes + (res.strokes === 1 ? " stroke" : " strokes") + " · par " + res.par;
    document.getElementById("btn-next-hole").textContent = res.last ? "See scorecard" : "Next hole";
    hint.classList.remove("show");
    setTimeout(function () {
      if (mode !== "mini") return;
      toastEl.classList.remove("show");
      toastTimer = 0;
      show("hole");
    }, 700);
  }

  function onCourseEnd(res) {
    var best = bestMini();
    var rec = best === null || res.total < best;
    if (rec) localStorage.setItem("ccg-mini-best", String(res.total));
    var rows = window.CAMP_HOLES.map(function (h, i) {
      return "<tr><td>" + h.id + "</td><td>" + h.name + "</td><td>" + h.par + "</td><td>" + res.scores[i] + "</td></tr>";
    }).join("");
    document.getElementById("card-body").innerHTML = rows;
    document.getElementById("card-total").textContent =
      "Total " + res.total + " · par " + res.par + (res.vs === 0 ? " · even" : res.vs < 0 ? " · " + res.vs : " · +" + res.vs);
    document.getElementById("card-best").textContent = rec ? "New best round!" : (bestMini() ? "Best round: " + bestMini() : "");
    GOALS.win("nine");
    if (res.vs <= 0) GOALS.win("par");
    var st = res.vs <= 0 ? 3 : res.vs <= 5 ? 2 : res.vs <= 12 ? 1 : 0;
    GOALS.stars(document.getElementById("card-stars"), st, st === 3 ? "All 3 stars!" : "Next star at " + (res.par + [12, 5, 0][st]) + " strokes");
    hint.classList.remove("show");
    show("card");
    if (rec) CampAudio.ace();
  }

  function startRange() {
    CampAudio.unlock();
    CampAudio.click();
    mode = "range";
    inRow = 0;
    show("");
    hud.classList.add("show");
    hint.textContent = helpText();
    hint.classList.add("show", "above");
    meters.classList.add("show");
    DrivingRange.resize();
    DrivingRange.start({
      mode: rangeMode,
      level: rangeLevel,
      onShot: function (s) {
        hint.classList.remove("show");
        inRow = s.target ? inRow + 1 : 0;
        if (s.target) {
          if (s.target === "Red canoe") GOALS.win("canoe");
          if (inRow >= 5) GOALS.win("row");
          if (GOALS.collect("targets", s.target) >= DrivingRange.targets().length) GOALS.win("all");
          if (rangeLevel === "hard" && s.target === "100 sign") GOALS.win("hard");
        }
        if (s.yards >= 100) GOALS.win("far");
        toast(s.yards + " yd · +" + s.points + (s.target ? " · " + s.target : ""), 1200);
        updateHud();
      },
      onEnd: onRangeEnd
    });
    updateHud();
  }

  function onRangeEnd(res) {
    var best = bestRange();
    var rec = res.mode === "bucket" && (best === null || res.score > best);
    if (rec) localStorage.setItem("ccg-range-best", String(res.score));
    document.getElementById("range-end-title").textContent = rec ? "New bucket best!" : "Bucket done";
    if (res.mode === "bucket" && res.score >= 1000) GOALS.win("bucket");
    GOALS.rate(document.getElementById("range-stars"), res.score, { easy: [500, 900, 1200], normal: [350, 700, 1000], hard: [250, 500, 800] }[res.level] || [500, 900, 1200], "points");
    document.getElementById("range-end-score").textContent = res.score + " points";
    document.getElementById("range-end-detail").textContent =
      "Longest carry " + res.bestCarry + " yd · " + res.shots + " balls · " + res.level;
    toastEl.classList.remove("show");
    toastTimer = 0;
    show("rangeEnd");
    meters.classList.remove("show");
    hint.classList.remove("show");
    if (rec) CampAudio.ace();
  }

  function updateHud() {
    if (mode === "mini") {
      var h = MiniGolf.current();
      document.getElementById("hud-a").innerHTML = "<span>Hole</span><strong>" + h.id + "/9</strong>";
      document.getElementById("hud-b").innerHTML = "<span>" + h.name + "</span><strong>Par " + h.par + "</strong>";
      document.getElementById("hud-c").innerHTML = "<span>Strokes</span><strong>" + MiniGolf.strokes() + "</strong>";
    } else if (mode === "range") {
      var left = DrivingRange.mode() === "bucket" ? DrivingRange.ballsLeft() : "∞";
      document.getElementById("hud-a").innerHTML = "<span>Balls</span><strong>" + left + "</strong>";
      document.getElementById("hud-b").innerHTML = "<span>Score</span><strong>" + DrivingRange.score() + "</strong>";
      var lastShot = DrivingRange.last();
      document.getElementById("hud-c").innerHTML = "<span>Carry</span><strong>" + (lastShot ? lastShot.yards + " yd" : "—") + "</strong>";
    }
  }

  function updateMeters() {
    if (mode !== "range") return;
    document.getElementById("power-fill").style.width = Math.round(DrivingRange.power() * 100) + "%";
    var sweet = DrivingRange.sweet();
    var sweetEl = document.getElementById("sweet");
    sweetEl.style.left = ((0.5 - sweet) * 100) + "%";
    sweetEl.style.width = (sweet * 200) + "%";
    document.getElementById("needle").style.left = (DrivingRange.needle() * 100) + "%";
  }

  function helpText() {
    if (mode === "range") return PAD.on ? "Stick aims. Hold A for power, let go!" : "Touch a target, hold for power, let go!";
    return PAD.on ? "Stick aims. Hold A for power, let go!" : "Drag back from the ball to aim and set power";
  }

  // Xbox and other controllers. Touch, mouse and keyboard keep working too.
  var FIRST = { title: "btn-mini", mini: "btn-play-mini", range: "btn-play-range", hole: "btn-next-hole", card: "btn-card-menu", rangeEnd: "btn-range-again" };
  var BACK = { mini: "btn-mini-back", range: "btn-range-back", card: "btn-card-menu", rangeEnd: "btn-range-menu" };
  var padSwing = false;
  PAD.onchange = function () { if (mode !== "title") hint.textContent = helpText(); if (!PAD.on) { MiniGolf.padOff(); if (padSwing) { DrivingRange.cancelSwing(); padSwing = false; } } };
  function padStep(dt) {
    if (!PAD.poll()) return;
    var h = PAD.hit, open = Object.keys(screens).filter(function (k) { return screens[k].classList.contains("show"); })[0];
    if (GOALS.pad(dt, PAD)) return;
    if (h.y) muteBtn.click();
    if (open) {
      padSwing = false;
      if (h.b && BACK[open]) document.getElementById(BACK[open]).click();
      else PAD.menu(screens[open], dt, document.getElementById(FIRST[open]));
      return;
    }
    PAD.play();
    if (h.menu || h.view) { goTitle(); return; }
    var hold = PAD.h.a || PAD.h.rt, dpad = (PAD.h.right ? 1 : 0) - (PAD.h.left ? 1 : 0);
    if (mode === "mini") {
      MiniGolf.pad(dt, { x: PAD.lx, y: PAD.ly }, dpad + PAD.rx + (PAD.h.rb ? 1 : 0) - (PAD.h.lb ? 1 : 0), hold, h.b);
    } else if (mode === "range") {
      var v = PAD.lx || PAD.rx;
      if (v || dpad) DrivingRange.nudgeAim((v * Math.abs(v) * 42 + dpad * 16) * dt);
      if (h.lb) DrivingRange.snapAim(-1);
      if (h.rb) DrivingRange.snapAim(1);
      if ((h.a || h.rt) && DrivingRange.state() === "landed") DrivingRange.next();
      else if ((h.a || h.rt) && DrivingRange.state() === "ready") { CampAudio.unlock(); DrivingRange.beginCharge(); padSwing = true; }
      else if (padSwing && h.b) { DrivingRange.cancelSwing(); padSwing = false; }
      else if (padSwing && !hold) { padSwing = false; if (DrivingRange.state() === "charge") { DrivingRange.releaseSwing(); PAD.buzz(70, 0.5); } }
    }
  }

  function frame(now) {
    var dt = Math.min(0.033, (now - last) / 1000 || 0.016);
    last = now;
    padStep(dt);
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) toastEl.classList.remove("show");
    }
    if (mode === "mini") {
      MiniGolf.step(dt);
      MiniGolf.draw();
      updateHud();
    } else if (mode === "range") {
      DrivingRange.step(dt);
      DrivingRange.draw();
      updateHud();
      updateMeters();
      if (DrivingRange.mode() === "free" && DrivingRange.state() === "done") {
        /* free practice never ends */
      }
    } else {
      DrivingRange.drawTitle(dt);
    }
    requestAnimationFrame(frame);
  }

  document.getElementById("btn-mini").onclick = function () { CampAudio.click(); show("mini"); };
  document.getElementById("btn-range").onclick = function () { CampAudio.click(); show("range"); };
  document.getElementById("btn-mini-back").onclick = goTitle;
  document.getElementById("btn-range-back").onclick = goTitle;
  document.getElementById("btn-play-mini").onclick = startMini;
  document.getElementById("btn-play-range").onclick = startRange;
  document.getElementById("btn-menu").onclick = goTitle;
  document.getElementById("btn-next-hole").onclick = function () {
    CampAudio.click();
    show("");
    toastEl.classList.remove("show");
    toastTimer = 0;
    if (!MiniGolf.nextHole()) return;
    hint.classList.add("show");
    updateHud();
  };
  document.getElementById("btn-card-menu").onclick = goTitle;
  document.getElementById("btn-range-again").onclick = startRange;
  document.getElementById("btn-range-menu").onclick = goTitle;
  muteBtn.onclick = function () {
    CampAudio.toggle();
    setMuteIcon();
  };

  document.querySelectorAll("[data-level]").forEach(function (btn) {
    btn.onclick = function () {
      rangeLevel = btn.getAttribute("data-level");
      localStorage.setItem("ccg-level", rangeLevel);
      document.querySelectorAll("[data-level]").forEach(function (b) {
        b.classList.toggle("on", b === btn);
      });
    };
    btn.classList.toggle("on", btn.getAttribute("data-level") === rangeLevel);
  });
  document.querySelectorAll("[data-rmode]").forEach(function (btn) {
    btn.onclick = function () {
      rangeMode = btn.getAttribute("data-rmode");
      document.querySelectorAll("[data-rmode]").forEach(function (b) {
        b.classList.toggle("on", b === btn);
      });
    };
  });

  window.addEventListener("keydown", function (e) {
    if (e.code === "Space") {
      e.preventDefault();
      if (mode === "range" && DrivingRange.state() === "ready") DrivingRange.beginCharge();
    }
  });
  window.addEventListener("keydown", function (e) {
    if (mode !== "range") return;
    if (e.code === "ArrowLeft") { e.preventDefault(); DrivingRange.nudgeAim(-2); }
    if (e.code === "ArrowRight") { e.preventDefault(); DrivingRange.nudgeAim(2); }
  });
  window.addEventListener("keyup", function (e) {
    if (e.code === "Space" && mode === "range") DrivingRange.releaseSwing();
  });
  window.addEventListener("resize", function () {
    MiniGolf.resize();
    DrivingRange.resize();
  });

  setMuteIcon();
  refreshBests();
  goTitle();
  requestAnimationFrame(frame);

  window.__golf = {
    mode: function () { return mode; },
    startMini: startMini,
    startRange: function (m, lvl) {
      if (m) rangeMode = m;
      if (lvl) rangeLevel = lvl;
      startRange();
    },
    mini: MiniGolf,
    range: DrivingRange,
    title: goTitle,
    show: show
  };
})();
