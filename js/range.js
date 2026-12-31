window.DrivingRange = (function () {
  var canvas, ctx, W, H, dpr;
  var running = false;
  var mode = "bucket";
  var level = "easy";
  var ballsLeft = 10;
  var shot = 0;
  var score = 0;
  var bestCarry = 0;
  var last = null;
  var state = "ready";
  var charging = false;
  var power = 0;
  var powerDir = 1;
  var needle = 0.5;
  var needleDir = 1;
  var swingT = 0;
  var ball = null;
  var trail = [];
  var particles = [];
  var wind = 0;
  var time = 0;
  var onShot = null;
  var onEnd = null;
  var message = "";
  var golferSwing = 0;

  var aim = 0;          // sideways yards-ish at 100 yards; 0 = straight ahead
  var AIM_MAX = 38;
  var pointer = null;

  // bar: how fast the power bar moves. slip: how far a missed sweet spot pushes the ball sideways.
  // loss: how much distance a poor swing costs. help: extra room around each target.
  var LEVELS = {
    easy: { sweet: 0.28, wind: 0, needle: 0.7, bar: 0.42, slip: 8, loss: 0.06, help: 6, label: "Easy" },
    normal: { sweet: 0.18, wind: 4, needle: 1.05, bar: 0.6, slip: 18, loss: 0.14, help: 2, label: "Normal" },
    hard: { sweet: 0.11, wind: 9, needle: 1.4, bar: 0.8, slip: 28, loss: 0.2, help: 0, label: "Hard" }
  };

  // The real things on the range. 56, 61 and 100 are the numbers on the real signs.
  // The canoes, barrel and wood board are placed by eye from the photo.
  var TARGETS = [
    { id: "canoe", name: "Red canoe", x: -9, z: 0.48, r: 7, pts: 120, color: "#a8434a", bonus: true },
    { id: "sign56", name: "56 sign", x: -18, z: 0.56, r: 7, pts: 50, color: "#f2c32e", text: "56" },
    { id: "sign61", name: "61 sign", x: 13, z: 0.61, r: 7, pts: 60, color: "#a5d93c", text: "61" },
    { id: "barrel", name: "Barrel", x: 3, z: 0.72, r: 6, pts: 70, color: "#4a3326" },
    { id: "board", name: "Wood board", x: 9, z: 0.84, r: 6, pts: 80, color: "#b3764a" },
    { id: "gray", name: "Gray canoe", x: 19, z: 0.9, r: 6, pts: 100, color: "#8d958f" },
    { id: "sign100", name: "100 sign", x: -6, z: 0.97, r: 6, pts: 110, color: "#f4f0e4", text: "100" }
  ];

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function project(x, z, y) {
    var horizon = H * 0.26;
    var near = H * (H < 520 ? 0.62 : 0.74);
    var zz = clamp(z, 0, 1.05);
    var gy = near + (horizon - near) * Math.pow(zz, 0.82);
    var scale = 1 - zz * 0.78;
    return {
      x: W * 0.5 + x * scale * W * 0.018,
      y: gy - (y || 0) * scale * H * 0.012,
      s: scale,
      gy: gy
    };
  }

  // Which direction was touched on the field? null when the touch is not on the grass.
  function aimFromScreen(sx, sy) {
    var horizon = H * 0.26;
    var near = H * (H < 520 ? 0.62 : 0.74);
    if (sy > near - 6 || sy < horizon - 40) return null;
    var zz = clamp(Math.pow(clamp((near - sy) / (near - horizon), 0, 1), 1 / 0.82), 0.12, 1);
    var x = (sx - W * 0.5) / ((1 - zz * 0.78) * W * 0.018);
    return clamp(x / zz, -AIM_MAX, AIM_MAX);
  }

  function carryFor(p) { return 14 + p * 90; }

  function start(opts) {
    mode = (opts && opts.mode) || "bucket";
    level = (opts && opts.level) || "easy";
    ballsLeft = mode === "bucket" ? 10 : 999;
    shot = 0;
    score = 0;
    bestCarry = 0;
    last = null;
    state = "ready";
    charging = false;
    power = 0;
    ball = null;
    trail = [];
    particles = [];
    aim = 0;
    pointer = null;
    message = "";
    wind = LEVELS[level].wind ? (Math.random() * 2 - 1) * LEVELS[level].wind : 0;
    running = true;
    onShot = opts && opts.onShot;
    onEnd = opts && opts.onEnd;
  }

  function stop() {
    running = false;
    charging = false;
    state = "ready";
  }

  function beginCharge() {
    if (!running || state !== "ready") return;
    CampAudio.unlock();
    charging = true;
    state = "charge";
    power = 0.08;
    powerDir = 1;
    // Easy always starts the needle in the same place. Normal and Hard vary it so no target is always unlucky.
    needle = level === "easy" ? 0.08 : Math.random();
    needleDir = level === "easy" || Math.random() < 0.5 ? 1 : -1;
  }

  function releaseSwing() {
    if (!running || state !== "charge") return;
    charging = false;
    var L = LEVELS[level];
    var accErr = Math.abs(needle - 0.5);
    var sweet = L.sweet;
    var quality = clamp(1 - accErr / (sweet + 0.22), 0.15, 1);
    if (accErr <= sweet) quality = clamp(0.78 + (1 - accErr / sweet) * 0.22, 0.78, 1);
    var carry = carryFor(power) * (1 - L.loss * (1 - quality));
    var miss = needle < 0.5 ? -Math.max(0, accErr - sweet) : Math.max(0, accErr - sweet);
    var side = aim * carry / 100 + miss * L.slip + wind * (carry / 100) * 0.8;
    launch(carry, side, quality);
  }

  function autoSwing(perfect) {
    if (state !== "ready") return false;
    beginCharge();
    power = perfect ? 0.86 : 0.7;
    needle = 0.5;
    releaseSwing();
    return true;
  }

  function launch(carry, side, quality) {
    state = "flight";
    swingT = 0;
    golferSwing = 0;
    CampAudio.swing();
    ball = {
      x: 0,
      z: 0.02,
      y: 0,
      toX: side,
      toZ: carry / 100,
      high: 7 + carry * 0.11,
      time: 0.8 + carry / 85,
      carry: carry,
      side: side,
      quality: quality,
      t: 0,
      landed: false
    };
    trail = [];
    shot += 1;
    if (mode === "bucket") ballsLeft -= 1;
  }

  function landBall() {
    ball.landed = true;
    ball.y = 0;
    CampAudio.land();
    var yards = Math.round(ball.z * 100);
    var pts = Math.max(5, Math.round(yards / 4));
    var hit = null;
    TARGETS.forEach(function (t) {
      var dx = (ball.x - t.x);
      var dz = (ball.z - t.z) * 100;
      var d = Math.hypot(dx, dz);
      if (d < t.r + 4 + LEVELS[level].help) {
        var add = t.pts + (t.bonus ? 40 : 0);
        if (!hit || d < hit.d) hit = { t: t, add: add, d: d };
      }
    });
    if (hit) {
      pts += hit.add;
      message = (hit.t.bonus ? "RED CANOE! +" : hit.t.name + " +") + hit.add;
      CampAudio.cheer();
      burst(ball.x, ball.z, hit.t.bonus ? 36 : 18);
    } else {
      message = yards + " yards";
    }
    score += pts;
    bestCarry = Math.max(bestCarry, yards);
    last = { yards: yards, points: pts, target: hit ? hit.t.name : "", score: score, quality: ball.quality };
    if (onShot) onShot(last);
    state = "landed";
    swingT = 0;
  }

  function burst(x, z, n) {
    for (var i = 0; i < n; i++) {
      particles.push({
        x: x, z: z, y: 1,
        vx: (Math.random() - 0.5) * 10,
        vz: (Math.random() - 0.5) * 0.08,
        vy: 4 + Math.random() * 8,
        life: 0.8 + Math.random() * 0.5,
        color: ["#f0b429", "#2f98a1", "#e25b3a", "#ffffff"][i % 4]
      });
    }
  }

  function nextBall() {
    if (mode === "bucket" && ballsLeft <= 0) {
      state = "done";
      running = false;
      if (onEnd) onEnd(result());
      return;
    }
    state = "ready";
    ball = null;
    trail = [];
    message = "";
    if (LEVELS[level].wind) wind = (Math.random() * 2 - 1) * LEVELS[level].wind;
  }

  function result() {
    return { score: score, bestCarry: bestCarry, shots: shot, mode: mode, level: level };
  }

  function step(dt) {
    time += dt;
    var L = LEVELS[level];
    if (state === "charge") {
      power += powerDir * dt * L.bar;
      if (power >= 1) { power = 1; powerDir = -1; }
      if (power <= 0.08) { power = 0.08; powerDir = 1; }
      needle += needleDir * dt * L.needle;
      if (needle >= 1) { needle = 1; needleDir = -1; }
      if (needle <= 0) { needle = 0; needleDir = 1; }
    }
    if (state === "flight" && ball) {
      golferSwing = Math.min(1, golferSwing + dt * 4);
      ball.t += dt;
      var f = Math.min(1, ball.t / ball.time);
      ball.x = ball.toX * f;
      ball.z = 0.02 + (ball.toZ - 0.02) * f;
      ball.y = ball.high * 4 * f * (1 - f);
      trail.push({ x: ball.x, z: ball.z, y: ball.y });
      if (trail.length > 28) trail.shift();
      if (f >= 1) landBall();
    } else if (state === "landed") {
      swingT += dt;
      if (swingT > 1.35) nextBall();
    }
    particles.forEach(function (p) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.vy -= 18 * dt;
      p.y += p.vy * dt;
    });
    particles = particles.filter(function (p) { return p.life > 0; });
  }

  function drawTreeBand(left) {
    var count = left ? 12 : 18;
    for (var i = 0; i < count; i++) {
      var z = 0.16 + i * (left ? 0.06 : 0.042);
      var p = project(left ? -30 - (i % 3) * 4 : 28 + (i % 4) * 4, z, 0);
      var h = (left ? 58 : 86) * p.s;
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      ctx.beginPath();
      ctx.ellipse(p.x + 4 * p.s, p.y, 12 * p.s, 4 * p.s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5a3a22";
      ctx.fillRect(p.x - 3.5 * p.s, p.y - h * 0.38, 7 * p.s, h * 0.38);
      ctx.fillStyle = i % 2 ? "#2a6430" : "#3b7d3c";
      ctx.beginPath();
      ctx.arc(p.x, p.y - h * 0.58, h * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#4c9a45";
      ctx.beginPath();
      ctx.arc(p.x - h * 0.16, p.y - h * 0.46, h * 0.22, 0, Math.PI * 2);
      ctx.arc(p.x + h * 0.14, p.y - h * 0.48, h * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSign(t) {
    var p = project(t.x, t.z, 0);
    var s = Math.max(0.55, p.s) * clamp(W / 560, 1.15, 1.35);
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 2, (t.text ? 12 : 26) * s, 4 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    if (t.id === "canoe" || t.id === "gray") {
      var L = (t.id === "canoe" ? 40 : 34) * s, hgt = 13 * s;
      ctx.fillStyle = t.color;
      ctx.beginPath();
      ctx.moveTo(p.x - L, p.y);
      ctx.quadraticCurveTo(p.x - L * 0.8, p.y - hgt, p.x, p.y - hgt);
      ctx.quadraticCurveTo(p.x + L * 0.8, p.y - hgt, p.x + L, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      ctx.moveTo(p.x - L * 0.72, p.y - hgt * 0.62);
      ctx.quadraticCurveTo(p.x, p.y - hgt * 1.05, p.x + L * 0.72, p.y - hgt * 0.62);
      ctx.stroke();
    } else if (t.id === "barrel") {
      ctx.fillStyle = t.color;
      ctx.fillRect(p.x - 10 * s, p.y - 24 * s, 20 * s, 24 * s);
      ctx.fillStyle = "#6d5040";
      ctx.fillRect(p.x - 10 * s, p.y - 19 * s, 20 * s, 2.5 * s);
      ctx.fillRect(p.x - 10 * s, p.y - 8 * s, 20 * s, 2.5 * s);
    } else if (t.id === "board") {
      ctx.fillStyle = t.color;
      ctx.fillRect(p.x - 12 * s, p.y - 34 * s, 24 * s, 34 * s);
      ctx.strokeStyle = "#7d4e2c";
      ctx.lineWidth = 2 * s;
      ctx.strokeRect(p.x - 12 * s, p.y - 34 * s, 24 * s, 34 * s);
    } else {
      var w = (t.text.length > 2 ? 36 : 30) * s;
      ctx.fillStyle = "#6b4a2e";
      ctx.fillRect(p.x - 2 * s, p.y - 24 * s, 4 * s, 24 * s);
      ctx.fillStyle = t.color;
      ctx.fillRect(p.x - w / 2, p.y - 46 * s, w, 24 * s);
      ctx.strokeStyle = "#1c1c1c";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(p.x - w / 2, p.y - 46 * s, w, 24 * s);
      ctx.fillStyle = "#1c1c1c";
      ctx.font = "bold " + 18 * s + "px Trebuchet MS, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(t.text, p.x, p.y - 27.5 * s);
      ctx.textAlign = "left";
    }
  }

  // Dotted aim line. Easy also shows a ring where the ball will come down.
  function drawAimLine() {
    if (state !== "ready" && state !== "charge") return;
    var far = level === "hard" ? 0.35 : 1;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (var z = 0.08; z <= far; z += 0.045) {
      var p = project(aim * z, z, 0);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.2 + 2.4 * p.s, 0, Math.PI * 2);
      ctx.fill();
    }
    if (level === "easy" && state === "charge") {
      var c = carryFor(power) / 100;
      var q = project(aim * c, c, 0);
      ctx.strokeStyle = "#ffd23a";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(q.x, q.y, 34 * q.s + 8, 12 * q.s + 4, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function draw() {
    var sky = ctx.createLinearGradient(0, 0, 0, H * 0.4);
    sky.addColorStop(0, "#7ec4ea");
    sky.addColorStop(1, "#d7eef8");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "#f4f7fb";
    ctx.beginPath();
    ctx.ellipse(W * 0.22, H * 0.12, 50, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(W * 0.7, H * 0.1, 70, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    var horizon = H * 0.27;
    ctx.fillStyle = "#2d5a30";
    ctx.fillRect(0, horizon - 28, W, 40);
    for (var i = 0; i < 22; i++) {
      ctx.fillStyle = i % 2 ? "#245028" : "#356b38";
      ctx.beginPath();
      ctx.arc((i + 0.5) * (W / 22), horizon - 8, 22 + (i % 3) * 6, 0, Math.PI * 2);
      ctx.fill();
    }

    var grass = ctx.createLinearGradient(0, horizon, 0, H);
    grass.addColorStop(0, "#6aaa45");
    grass.addColorStop(1, "#3f7d32");
    ctx.fillStyle = grass;
    ctx.fillRect(0, horizon, W, H - horizon);

    for (var s = 0; s < 10; s++) {
      var z0 = s / 10, z1 = (s + 0.5) / 10;
      var a = project(-40, z0, 0), b = project(40, z0, 0);
      var c = project(40, z1, 0), d = project(-40, z1, 0);
      ctx.fillStyle = s % 2 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
      ctx.fill();
    }

    [25, 50, 75, 100].forEach(function (yd) {
      var p = project(22, yd / 100, 0);
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.font = "bold " + Math.max(10, 14 * p.s) + "px Trebuchet MS";
      ctx.fillText(yd + " yd", p.x, p.y);
    });

    drawTreeBand(true);
    drawTreeBand(false);
    TARGETS.slice().sort(function (a, b) { return b.z - a.z; }).forEach(drawSign);
    drawAimLine();

    var shed = project(24, 0.08, 0);
    ctx.fillStyle = "#d9c7a2";
    ctx.fillRect(shed.x - 16 * shed.s, shed.y - 18 * shed.s, 32 * shed.s, 18 * shed.s);
    ctx.fillStyle = "#efe6d2";
    ctx.beginPath();
    ctx.moveTo(shed.x - 18 * shed.s, shed.y - 18 * shed.s);
    ctx.lineTo(shed.x, shed.y - 28 * shed.s);
    ctx.lineTo(shed.x + 18 * shed.s, shed.y - 18 * shed.s);
    ctx.fill();

    var short = H < 520;
    ctx.fillStyle = "#d8c7a4";
    ctx.fillRect(0, H * (short ? 0.62 : 0.74), W, H);
    var matW = Math.min(180, W * 0.42), matH = Math.min(short ? 48 : 70, H * 0.12);
    var matX = W * 0.5 - matW / 2, matY = H * (short ? 0.64 : 0.76);
    ctx.fillStyle = "#2f7a34";
    ctx.fillRect(matX, matY, matW, matH);
    ctx.strokeStyle = "#f0d24a";
    ctx.lineWidth = 2;
    for (var g = 0; g < 4; g++) {
      ctx.beginPath();
      ctx.moveTo(matX + matW * 0.2 + g * matW * 0.18, matY + 6);
      ctx.lineTo(matX + matW * 0.2 + g * matW * 0.18, matY + matH - 6);
      ctx.stroke();
    }
    for (var gyi = 1; gyi < 3; gyi++) {
      ctx.beginPath();
      ctx.moveTo(matX + 8, matY + gyi * matH / 3);
      ctx.lineTo(matX + matW - 8, matY + gyi * matH / 3);
      ctx.stroke();
    }
    ctx.strokeStyle = "#f4f0e4";
    ctx.strokeRect(matX + 4, matY + 4, matW - 8, matH - 8);
    ctx.fillStyle = "#2f6d32";
    ctx.fillRect(matX + matW + 8, matY + 16, 40, 30);
    ctx.fillStyle = "#f0d24a";
    for (var b = 0; b < 8; b++) {
      ctx.beginPath();
      ctx.arc(matX + matW + 16 + (b % 4) * 8, matY + 26 + Math.floor(b / 4) * 9, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    var gx = W * 0.5, gy = H * (short ? 0.72 : 0.84);
    ctx.fillStyle = "#1d3a28";
    ctx.beginPath();
    ctx.ellipse(gx, gy + 8, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f2c7a0";
    ctx.beginPath();
    ctx.arc(gx, gy - 46, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f0d24a";
    ctx.fillRect(gx - 12, gy - 58, 24, 8);
    ctx.fillStyle = "#7ec8ea";
    ctx.fillRect(gx - 12, gy - 36, 24, 28);
    ctx.fillStyle = "#2b2b2b";
    ctx.fillRect(gx - 10, gy - 8, 8, 16);
    ctx.fillRect(gx + 2, gy - 8, 8, 16);
    ctx.strokeStyle = "#d9dde2";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(gx + 10, gy - 28);
    ctx.lineTo(gx + 18 + golferSwing * 16, gy - 10 - golferSwing * 30);
    ctx.stroke();

    trail.forEach(function (t, i) {
      var p = project(t.x, t.z, t.y);
      ctx.globalAlpha = i / trail.length;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.2 * p.s + 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    });

    if (ball) {
      var bp = project(ball.x, ball.z, ball.y);
      ctx.fillStyle = "rgba(0,0,0,0.2)";
      var sh = project(ball.x, ball.z, 0);
      ctx.beginPath();
      ctx.ellipse(sh.x, sh.y, 6 * bp.s, 2.5 * bp.s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fffef6";
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, Math.max(5, 8 * bp.s), 0, Math.PI * 2);
      ctx.fill();
    } else if (state === "ready" || state === "charge") {
      ctx.fillStyle = "#fffef6";
      ctx.beginPath();
      ctx.arc(W * 0.5 + 8, H * (H < 520 ? 0.68 : 0.8), 6, 0, Math.PI * 2);
      ctx.fill();
    }

    particles.forEach(function (p) {
      var q = project(p.x, p.z, Math.max(0, p.y));
      ctx.globalAlpha = clamp(p.life, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(q.x, q.y, 5, 5);
      ctx.globalAlpha = 1;
    });

    if (level !== "easy") {
      ctx.fillStyle = "rgba(22,52,58,0.85)";
      ctx.fillRect(8, H * 0.24 - 17, 94, 24);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 14px Trebuchet MS, sans-serif";
      ctx.fillText("Wind " + (wind >= 0 ? "→ " : "← ") + Math.abs(wind).toFixed(1), 15, H * 0.24);
    }
  }

  function place(e) {
    var rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onPointerDown(e) {
    if (!running) return;
    if (state === "landed") { nextBall(); return; }
    if (state !== "ready") return;
    var p = place(e);
    var a = aimFromScreen(p.x, p.y);
    if (a !== null) aim = a;
    pointer = { id: e.pointerId, x: p.x, aim: aim };
    beginCharge();
  }

  function onPointerMove(e) {
    if (!pointer || state !== "charge" || e.pointerId !== pointer.id) return;
    var p = place(e);
    var a = aimFromScreen(p.x, p.y);
    aim = a !== null ? a : clamp(pointer.aim + (p.x - pointer.x) / W * 90, -AIM_MAX, AIM_MAX);
  }

  function onPointerUp(e) {
    if (!pointer || e.pointerId !== pointer.id) return;
    pointer = null;
    if (state === "charge") releaseSwing();
  }

  // An interrupted touch puts the swing back instead of wasting a ball.
  function onPointerCancel(e) {
    if (!pointer || e.pointerId !== pointer.id) return;
    pointer = null;
    if (state === "charge") { state = "ready"; charging = false; power = 0; }
  }

  function nudgeAim(d) {
    if (running && (state === "ready" || state === "charge")) aim = clamp(aim + d, -AIM_MAX, AIM_MAX);
  }

  function bind(c) {
    canvas = c;
    ctx = canvas.getContext("2d");
    canvas.addEventListener("pointerdown", function (e) {
      if (!running) return;
      e.preventDefault();
      onPointerDown(e);
    });
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("resize", function () { if (canvas) resize(); });
    resize();
  }

  return {
    bind: bind,
    resize: resize,
    start: start,
    stop: stop,
    step: step,
    draw: draw,
    autoSwing: autoSwing,
    nudgeAim: nudgeAim,
    targets: function () { return TARGETS; },
    targetScreen: function (i) { var t = TARGETS[i]; return project(t.x, t.z, 0); },
    beginCharge: beginCharge,
    releaseSwing: releaseSwing,
    nextBall: nextBall,
    isRunning: function () { return running; },
    state: function () { return state; },
    score: function () { return score; },
    ballsLeft: function () { return ballsLeft; },
    shot: function () { return shot; },
    last: function () { return last; },
    message: function () { return message; },
    power: function () { return power; },
    needle: function () { return needle; },
    sweet: function () { return LEVELS[level].sweet; },
    level: function () { return level; },
    mode: function () { return mode; },
    result: result,
    inFlight: function () { return state === "flight"; }
  };
})();
