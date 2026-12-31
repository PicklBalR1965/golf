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
  // Looks only: none of these change where a ball goes.
  var A = window.CampArt, back = null, tee = null, backKey = "", pose = 0, wobble = {}, rings = [], pops = [];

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
    rings.push({ x: ball.x, z: ball.z, t: 0 });
    pops.push({ x: ball.x, z: ball.z, t: 0, text: "+" + pts, big: !!hit });
    if (hit) wobble[hit.t.id] = 1;
    for (var gi = 0; gi < 10; gi++) particles.push({ x: ball.x, z: ball.z, y: 0.5, vx: (Math.random() - 0.5) * 8, vz: (Math.random() - 0.5) * 0.05, vy: 3 + Math.random() * 6, life: 0.4 + Math.random() * 0.3, color: ["#4f9e3a", "#8ccf55", "#7a5a34"][gi % 3], kind: "grass", spin: 0 });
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
        color: ["#ffd23a", "#2fb7e6", "#ff6a4d", "#ffffff", "#7be07a", "#d58bff"][i % 6],
        kind: i % 3 === 0 ? "star" : "bit",
        spin: Math.random() * 6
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
    // Looks only from here to the flight: golfer pose, rings, pop-up points, wobbling targets.
    var want = state === "charge" ? -1 : state === "flight" || state === "landed" ? 1 : 0;
    pose += (want - pose) * Math.min(1, dt * (want === 1 ? 26 : want === -1 ? 5 : 9));
    if (Math.abs(pose - want) < 0.004) pose = want;
    rings.forEach(function (o) { o.t += dt; }); rings = rings.filter(function (o) { return o.t < 0.7; });
    pops.forEach(function (o) { o.t += dt; }); pops = pops.filter(function (o) { return o.t < 1.2; });
    Object.keys(wobble).forEach(function (k) { wobble[k] = Math.max(0, wobble[k] - dt * 1.3); });
    if (state === "flight" && ball) {
      golferSwing = Math.min(1, golferSwing + dt * 4);
      ball.t += dt;
      var f = Math.min(1, ball.t / ball.time);
      ball.x = ball.toX * f;
      ball.z = 0.02 + (ball.toZ - 0.02) * f;
      ball.y = ball.high * 4 * f * (1 - f);
      trail.push({ x: ball.x, z: ball.z, y: ball.y });
      if (trail.length > 34) trail.shift();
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

  function paintBack(x) {
    var horizon = H * 0.27, r = A.rng(77), i;
    var sky = x.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, "#2f8fe0"); sky.addColorStop(0.55, "#7cc6f2"); sky.addColorStop(1, "#ffe9c2");
    x.fillStyle = sky; x.fillRect(0, 0, W, horizon + 2);
    var sx = W * 0.8, sy = H * 0.1, sun = x.createRadialGradient(sx, sy, 4, sx, sy, Math.max(W, H) * 0.34);
    sun.addColorStop(0, "rgba(255,250,215,1)"); sun.addColorStop(0.07, "rgba(255,240,170,0.9)");
    sun.addColorStop(0.2, "rgba(255,232,160,0.32)"); sun.addColorStop(1, "rgba(255,230,160,0)");
    x.fillStyle = sun; x.fillRect(0, 0, W, horizon);
  }

  // The woods, the field and the trees down both sides.
  function paintField(x) {
    var horizon = H * 0.27, r = A.rng(42), i, z, k = A.clamp(W / 620, 0.8, 1.5);
    var th = A.clamp(H * 0.15, 54, 110), n;
    n = Math.ceil(W / (th * 0.34));
    for (i = -1; i <= n; i++) A.tree(x, (i * 7 + 3) % 6, i * th * 0.34 + r() * 14, horizon + 2, th * (0.95 + r() * 0.35));
    x.fillStyle = "rgba(150,190,205,0.3)"; x.globalCompositeOperation = "source-atop"; x.fillRect(0, 0, W, horizon + 6); x.globalCompositeOperation = "source-over";
    var ug = x.createLinearGradient(0, horizon - th * 0.42, 0, horizon + 6);
    ug.addColorStop(0, "rgba(22,62,38,0)"); ug.addColorStop(0.45, "rgba(20,58,34,0.95)"); ug.addColorStop(1, "#163f24");
    x.fillStyle = ug; x.fillRect(0, horizon - th * 0.42, W, th * 0.42 + 6);
    n = Math.ceil(W / (th * 0.42));
    for (i = -1; i <= n; i++) A.tree(x, (i * 5 + 1) % 6, i * th * 0.42 + r() * 20, horizon + 7, th * (0.62 + r() * 0.3));
    var gr = x.createLinearGradient(0, horizon, 0, H);
    gr.addColorStop(0, "#a5cf5c"); gr.addColorStop(0.18, "#7fbd4a"); gr.addColorStop(0.6, "#4f9e3a"); gr.addColorStop(1, "#38812f");
    x.fillStyle = gr; x.fillRect(0, horizon + 4, W, H);
    var sh = x.createLinearGradient(0, horizon + 4, 0, horizon + 22);
    sh.addColorStop(0, "rgba(16,52,22,0.6)"); sh.addColorStop(1, "rgba(16,52,22,0)");
    x.fillStyle = sh; x.fillRect(0, horizon + 4, W, 20);
    // mowing stripes running to the woods
    for (i = -14; i < 14; i++) {
      if (i & 1) continue;
      var a = project(i * 7, 0, 0), b = project(i * 7 + 7, 0, 0), c = project(i * 7 + 7, 1.05, 0), d = project(i * 7, 1.05, 0);
      x.fillStyle = "rgba(225,255,150,0.13)";
      x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.lineTo(c.x, c.y); x.lineTo(d.x, d.y); x.fill();
    }
    x.fillStyle = A.pattern(x, "grass"); x.globalAlpha = 0.95;
    x.fillRect(0, horizon + 30, W, H); x.globalAlpha = 1;
    // yard lines painted on the grass
    [25, 50, 75].forEach(function (yd) {
      var a = project(-26, yd / 100, 0), b = project(26, yd / 100, 0);
      x.strokeStyle = "rgba(255,255,255,0.3)"; x.lineWidth = 1 + 2 * a.s;
      x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
      var p = project(26, yd / 100, 0), f = Math.max(11, 17 * p.s);
      x.font = "800 " + f + "px ui-rounded, 'Trebuchet MS', sans-serif"; x.textAlign = "right";
      x.fillStyle = "rgba(20,60,22,0.55)"; x.fillText(yd + " yd", p.x + 1, p.y - 3);
      x.fillStyle = "rgba(255,255,255,0.92)"; x.fillText(yd + " yd", p.x, p.y - 4); x.textAlign = "left";
    });
    // wildflowers
    for (i = 0; i < 110; i++) {
      z = r(); var side = r() < 0.5 ? -1 : 1, q = project(side * (27 + r() * 26), z * 0.95, 0);
      x.fillStyle = ["#fff", "#ffe25a", "#ff9ac0", "#c9a4ff"][i % 4]; x.globalAlpha = 0.9;
      x.beginPath(); x.arc(q.x, q.y, 0.8 + 1.7 * q.s, 0, 7); x.fill();
    }
    x.globalAlpha = 1;
    // side woods, far to near
    for (i = 0; i < 30; i++) {
      z = 0.98 - i * 0.03;
      [-1, 1].forEach(function (s) {
        var p = project(s * (37 + (i % 3) * 6 + r() * 4), z, 0), h = (92 + r() * 46) * p.s * k;
        A.softShadow(x, p.x - h * 0.16, p.y + 1, h * 0.42, h * 0.1, 0.42);
        A.tree(x, (i * 3 + (s > 0 ? 2 : 0)) % 6, p.x, p.y + 2, h);
      });
    }
    // little camp shed
    var g = project(33, 0.33, 0), u = g.s * k * 1.2;
    A.softShadow(x, g.x - 8 * u, g.y, 34 * u, 7 * u, 0.4);
    x.fillStyle = "#c2a274"; x.fillRect(g.x - 22 * u, g.y - 26 * u, 44 * u, 26 * u);
    x.fillStyle = "rgba(90,60,30,0.35)"; for (i = 0; i < 7; i++) x.fillRect(g.x + (-22 + i * 6.5) * u, g.y - 26 * u, 1.2 * u, 26 * u);
    x.fillStyle = "#6e4a2c"; x.fillRect(g.x - 6 * u, g.y - 18 * u, 12 * u, 18 * u);
    x.fillStyle = "#efe7d4"; x.beginPath(); x.moveTo(g.x - 28 * u, g.y - 25 * u); x.lineTo(g.x, g.y - 44 * u); x.lineTo(g.x + 28 * u, g.y - 25 * u); x.fill();
    x.fillStyle = "rgba(120,95,60,0.3)"; x.beginPath(); x.moveTo(g.x, g.y - 44 * u); x.lineTo(g.x + 28 * u, g.y - 25 * u); x.lineTo(g.x + 4 * u, g.y - 25 * u); x.fill();
  }

  function teeLine() { return H * (H < 520 ? 0.62 : 0.74); }

  // The concrete strip, green mat with its yellow grid, and the tray of yellow balls.
  function paintTee(x) {
    var short = H < 520, y0 = teeLine(), r = A.rng(9), i;
    var c = x.createLinearGradient(0, y0, 0, H);
    c.addColorStop(0, "#efe2c8"); c.addColorStop(0.35, "#dccbab"); c.addColorStop(1, "#bfa985");
    x.fillStyle = "rgba(20,55,20,0.45)"; x.fillRect(0, y0 - 3, W, 5);
    x.fillStyle = c; x.fillRect(0, y0, W, H - y0);
    x.fillStyle = A.pattern(x, "concrete"); x.fillRect(0, y0, W, H - y0);
    x.strokeStyle = "rgba(110,88,58,0.35)"; x.lineWidth = 2;
    [0.12, 0.88].forEach(function (f) { x.beginPath(); x.moveTo(W * f, y0); x.lineTo(W * (f + (f - 0.5) * 0.35), H); x.stroke(); });
    for (i = 0; i < W / 3; i++) {
      var gx = r() * W, gh = 4 + r() * 8;
      x.strokeStyle = ["#3f8a34", "#5aa843", "#2f7230"][i % 3]; x.lineWidth = 1.6;
      x.beginPath(); x.moveTo(gx, y0 + 3); x.quadraticCurveTo(gx + (r() - 0.5) * 4, y0 - gh * 0.5, gx + (r() - 0.5) * 9, y0 - gh); x.stroke();
    }
    var mw = Math.min(250, W * 0.5), mh = Math.min(short ? 50 : 92, H * 0.13), mx = W * 0.5 - mw * 0.5, my = H * (short ? 0.645 : 0.765), sk = mw * 0.07;
    function quad(inset) {
      x.beginPath(); x.moveTo(mx + sk + inset, my + inset * 0.6); x.lineTo(mx + mw - sk - inset, my + inset * 0.6);
      x.lineTo(mx + mw - inset, my + mh - inset * 0.6); x.lineTo(mx + inset, my + mh - inset * 0.6); x.closePath();
    }
    x.save(); x.translate(0, 6); x.fillStyle = "rgba(60,40,20,0.4)"; quad(-2); x.fill(); x.restore();
    x.save(); x.translate(0, 4); x.fillStyle = "#143f22"; quad(0); x.fill(); x.restore();
    var mg = x.createLinearGradient(0, my, 0, my + mh); mg.addColorStop(0, "#2b7a3d"); mg.addColorStop(1, "#1d6231");
    x.fillStyle = mg; quad(0); x.fill();
    x.save(); quad(0); x.clip(); x.fillStyle = A.pattern(x, "grass"); x.globalAlpha = 0.8; x.fillRect(mx, my, mw, mh); x.restore();
    x.strokeStyle = "rgba(255,255,255,0.85)"; x.lineWidth = 1.4; quad(6); x.stroke();
    x.setLineDash([1.5, 4]); x.lineWidth = 5; quad(8); x.stroke(); x.setLineDash([]);
    x.strokeStyle = "#f3cf3f"; x.lineWidth = 2;
    for (i = 0; i < 5; i++) {
      var f = 0.42 + i * 0.085, t = (f - 0.5) * (mw - sk * 2), b = (f - 0.5) * mw;
      x.beginPath(); x.moveTo(W * 0.5 + t, my + mh * 0.2); x.lineTo(W * 0.5 + b, my + mh * 0.8); x.stroke();
      var ly = my + mh * (0.24 + i * 0.13); x.beginPath(); x.moveTo(W * 0.5 - mw * 0.1, ly); x.lineTo(W * 0.5 + mw * 0.28, ly); x.stroke();
    }
    var tx = mx + mw + 10, tw = Math.min(66, W - tx - 8), tyy = my + mh * 0.22, thh = Math.min(46, mh * 0.75);
    if (tw > 26) {
      A.softShadow(x, tx + tw / 2, tyy + thh, tw * 0.62, 7, 0.45);
      x.fillStyle = "#22573a"; A.rounded(x, tx, tyy, tw, thh, 6); x.fill();
      x.fillStyle = "#173d29"; A.rounded(x, tx + 3, tyy + 3, tw - 6, thh - 9, 4); x.fill();
      for (i = 0; i < 26; i++) {
        var bx = tx + 8 + r() * (tw - 16), by = tyy + 7 + (i / 26) * Math.max(4, thh - 20);
        A.ball(x, bx, by, 4, true);
      }
    }
  }

  function layers() {
    var key = W + "x" + H + "x" + dpr;
    if (key === backKey) return;
    backKey = key;
    back = [A.layer(W, H * 0.3, dpr, paintBack), A.layer(W, H, dpr, paintField)];
    tee = A.layer(W, H, dpr, paintTee);
  }

  function drawSign(t) {
    var p = project(t.x, t.z, 0);
    var s = Math.max(0.55, p.s) * clamp(W / 560, 1.15, 1.35);
    var w0 = wobble[t.id] || 0;
    A.softShadow(ctx, p.x - 6 * s, p.y + 1, (t.text ? 17 : t.id === "canoe" || t.id === "gray" ? 46 : 22) * s, 6 * s, 0.5);
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(Math.sin(w0 * 26) * 0.22 * w0); ctx.scale(1 + 0.16 * w0, 1 + 0.16 * w0); ctx.translate(-p.x, -p.y);
    var g;
    if (t.id === "canoe" || t.id === "gray") {
      var L = (t.id === "canoe" ? 40 : 34) * s, hgt = 14 * s;
      g = ctx.createLinearGradient(0, p.y - hgt, 0, p.y);
      if (t.id === "canoe") { g.addColorStop(0, "#ff8a7d"); g.addColorStop(0.35, "#d2413f"); g.addColorStop(1, "#7d1f2a"); }
      else { g.addColorStop(0, "#e6ecea"); g.addColorStop(0.4, "#a3afab"); g.addColorStop(1, "#5a6662"); }
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(p.x - L, p.y - 2 * s);
      ctx.quadraticCurveTo(p.x - L * 0.78, p.y - hgt, p.x, p.y - hgt);
      ctx.quadraticCurveTo(p.x + L * 0.78, p.y - hgt, p.x + L, p.y - 2 * s);
      ctx.quadraticCurveTo(p.x, p.y + 4 * s, p.x - L, p.y - 2 * s); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.6)"; ctx.lineWidth = 1.6 * s;
      ctx.beginPath(); ctx.moveTo(p.x - L * 0.7, p.y - hgt * 0.72); ctx.quadraticCurveTo(p.x, p.y - hgt * 1.08, p.x + L * 0.7, p.y - hgt * 0.72); ctx.stroke();
      ctx.strokeStyle = "rgba(50,10,16,0.4)"; ctx.beginPath(); ctx.moveTo(p.x - L * 0.92, p.y - 3 * s); ctx.quadraticCurveTo(p.x, p.y + 1 * s, p.x + L * 0.92, p.y - 3 * s); ctx.stroke();
    } else if (t.id === "barrel") {
      g = ctx.createLinearGradient(p.x - 11 * s, 0, p.x + 11 * s, 0);
      g.addColorStop(0, "#a9744a"); g.addColorStop(0.4, "#7c4d2c"); g.addColorStop(1, "#3f2414");
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(p.x - 9 * s, p.y); ctx.quadraticCurveTo(p.x - 13 * s, p.y - 13 * s, p.x - 9 * s, p.y - 26 * s);
      ctx.lineTo(p.x + 9 * s, p.y - 26 * s); ctx.quadraticCurveTo(p.x + 13 * s, p.y - 13 * s, p.x + 9 * s, p.y); ctx.fill();
      ctx.fillStyle = "#b9c0c4"; ctx.fillRect(p.x - 10.6 * s, p.y - 20 * s, 21.2 * s, 2.6 * s); ctx.fillRect(p.x - 10.6 * s, p.y - 8 * s, 21.2 * s, 2.6 * s);
      ctx.fillStyle = "#4a2e1a"; ctx.beginPath(); ctx.ellipse(p.x, p.y - 26 * s, 9 * s, 2.8 * s, 0, 0, 7); ctx.fill();
    } else if (t.id === "board") {
      g = ctx.createLinearGradient(p.x - 13 * s, 0, p.x + 13 * s, 0);
      g.addColorStop(0, "#dca06a"); g.addColorStop(1, "#a56a3b");
      ctx.fillStyle = "#7d4e2c"; ctx.fillRect(p.x - 13.5 * s, p.y - 37 * s, 27 * s, 37 * s);
      ctx.fillStyle = g; ctx.fillRect(p.x - 12 * s, p.y - 35.5 * s, 24 * s, 34 * s);
      ctx.strokeStyle = "rgba(90,50,20,0.55)"; ctx.lineWidth = 1 * s;
      for (var i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(p.x + (-12 + i * 6) * s, p.y - 35 * s); ctx.lineTo(p.x + (-12 + i * 6) * s, p.y - 2 * s); ctx.stroke(); }
      ["#fff", "#e9503f", "#fff"].forEach(function (c, k) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(p.x, p.y - 20 * s, (9 - k * 3) * s, 0, 7); ctx.fill(); });
    } else {
      var w = (t.text.length > 2 ? 40 : 32) * s;
      g = ctx.createLinearGradient(p.x - 2.5 * s, 0, p.x + 2.5 * s, 0); g.addColorStop(0, "#a5764b"); g.addColorStop(1, "#54371f");
      ctx.fillStyle = g; ctx.fillRect(p.x - 2.5 * s, p.y - 26 * s, 5 * s, 26 * s);
      ctx.fillStyle = "rgba(0,0,0,0.3)"; A.rounded(ctx, p.x - w / 2 + 2 * s, p.y - 47 * s, w, 26 * s, 4 * s); ctx.fill();
      ctx.fillStyle = "#2a2a2a"; A.rounded(ctx, p.x - w / 2, p.y - 50 * s, w, 27 * s, 4 * s); ctx.fill();
      ctx.fillStyle = t.color; A.rounded(ctx, p.x - w / 2 + 1.8 * s, p.y - 48.2 * s, w - 3.6 * s, 23.4 * s, 3 * s); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fillRect(p.x - w / 2 + 3 * s, p.y - 47 * s, w - 6 * s, 7 * s);
      ctx.fillStyle = "#1c1c1c"; ctx.font = "900 " + 19 * s + "px ui-rounded, 'Trebuchet MS', sans-serif"; ctx.textAlign = "center";
      ctx.fillText(t.text, p.x, p.y - 29.6 * s); ctx.textAlign = "left";
    }
    ctx.restore();
  }

  // Dotted aim line. Easy also shows a ring where the ball will come down.
  function drawAimLine() {
    if (state !== "ready" && state !== "charge") return;
    var far = level === "hard" ? 0.35 : 1;
    var flow = (time * 0.09) % 0.045;
    for (var z = 0.08 + flow; z <= far; z += 0.045) {
      var p = project(aim * z, z, 0);
      ctx.fillStyle = "rgba(20,60,25,0.35)"; ctx.beginPath(); ctx.ellipse(p.x + 1, p.y + 1.5, 1.6 + 3 * p.s, 0.9 + 1.7 * p.s, 0, 0, 7); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.95)"; ctx.beginPath(); ctx.ellipse(p.x, p.y, 1.4 + 2.8 * p.s, 0.9 + 1.7 * p.s, 0, 0, 7); ctx.fill();
    }
    if (level === "easy" && state === "charge") {
      var c = carryFor(power) / 100;
      var q = project(aim * c, c, 0);
      var pulse = 1 + Math.sin(time * 9) * 0.06, ra = (34 * q.s + 9) * pulse, rb = (13 * q.s + 4) * pulse;
      ctx.fillStyle = "rgba(255,214,60,0.28)"; ctx.beginPath(); ctx.ellipse(q.x, q.y, ra, rb, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = "rgba(90,55,0,0.5)"; ctx.lineWidth = 6; ctx.stroke();
      ctx.strokeStyle = "#ffdb3d"; ctx.lineWidth = 3.5; ctx.stroke();
    }
  }

  function drawScenery() {
    layers();
    ctx.drawImage(back[0], 0, 0, W, H * 0.3);
    A.clouds(ctx, W, H, time);
    ctx.drawImage(back[1], 0, 0, W, H);
  }

  function drawTee(swing) {
    ctx.drawImage(tee, 0, 0, W, H);
    var short = H < 520, u = A.clamp(Math.min(W / 390, H / 620), 0.78, 1.45) * (short ? 1.0 : 1.12);
    var gy = H * (short ? 0.725 : 0.85);
    A.golfer(ctx, W * 0.5 - 34 * u, gy, u, swing, time);
    return { x: W * 0.5, y: gy - 3, u: u };
  }

  // Shown behind the menus.
  function drawTitle(dt) {
    time += dt;
    drawScenery();
    TARGETS.slice().sort(function (a, b) { return b.z - a.z; }).forEach(drawSign);
    var c = time % 5, s = c < 2.6 ? 0 : c < 3.5 ? -A.ease((c - 2.6) / 0.9) : c < 3.75 ? A.mix(-1, 1, A.ease((c - 3.5) / 0.25)) : c < 4.5 ? 1 : 1 - A.ease((c - 4.5) / 0.5);
    drawTee(s);
  }

  function draw() {
    drawScenery();
    TARGETS.slice().sort(function (a, b) { return b.z - a.z; }).forEach(drawSign);
    drawAimLine();
    rings.forEach(function (o) {
      var p = project(o.x, o.z, 0), f = o.t / 0.7;
      ctx.strokeStyle = "rgba(255,255,255," + (0.8 * (1 - f)) + ")"; ctx.lineWidth = 3 * (1 - f) + 0.5;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, (8 + 60 * f) * p.s + 4, (3 + 22 * f) * p.s + 1.5, 0, 0, 7); ctx.stroke();
    });
    var spot = drawTee(pose);
    if (state === "ready" || state === "charge") {
      A.softShadow(ctx, spot.x - 1, spot.y + 5, 9, 3.5, 0.5);
      A.ball(ctx, spot.x, spot.y, 5.5 * spot.u, true);
    }
    if (trail.length > 1) {
      var L = [], R = [], i, n = trail.length;
      for (i = 0; i < n; i++) {
        var p0 = project(trail[i].x, trail[i].z, trail[i].y), pn = project(trail[Math.min(n - 1, i + 1)].x, trail[Math.min(n - 1, i + 1)].z, trail[Math.min(n - 1, i + 1)].y), pb = project(trail[Math.max(0, i - 1)].x, trail[Math.max(0, i - 1)].z, trail[Math.max(0, i - 1)].y);
        var dx = pn.x - pb.x, dy = pn.y - pb.y, len = Math.hypot(dx, dy) || 1, wd = (i / n) * (5.5 * p0.s + 1.2) * (ball && ball.landed ? Math.max(0, 1 - swingT * 2.4) : 1);
        L.push([p0.x - dy / len * wd, p0.y + dx / len * wd]); R.unshift([p0.x + dy / len * wd, p0.y - dx / len * wd]);
      }
      var a0 = project(trail[0].x, trail[0].z, trail[0].y), a1 = project(trail[n - 1].x, trail[n - 1].z, trail[n - 1].y);
      var tg = ctx.createLinearGradient(a0.x, a0.y, a1.x, a1.y + 0.01);
      tg.addColorStop(0, "rgba(255,255,255,0)"); tg.addColorStop(0.6, "rgba(255,240,150,0.55)"); tg.addColorStop(1, "rgba(255,255,255,0.95)");
      ctx.fillStyle = tg; ctx.beginPath(); L.concat(R).forEach(function (q, k) { if (k) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.fill();
    }
    if (ball) {
      var bp = project(ball.x, ball.z, ball.y), sh = project(ball.x, ball.z, 0);
      A.softShadow(ctx, sh.x, sh.y, 9 * sh.s + 3, 3.5 * sh.s + 1.5, 0.55);
      var hop = ball.landed ? Math.abs(Math.sin(swingT * 9)) * Math.max(0, 1 - swingT * 1.8) * 16 * sh.s : 0;
      A.ball(ctx, bp.x, bp.y - hop, Math.max(4.6, 8 * bp.s), true, ball.t * 9, 0);
    }
    particles.forEach(function (p) {
      var q = project(p.x, p.z, Math.max(0, p.y)), z = (3 + 5 * q.s) * clamp(p.life * 1.6, 0, 1);
      ctx.globalAlpha = clamp(p.life * 1.8, 0, 1); ctx.fillStyle = p.color;
      if (p.kind === "star") A.star(ctx, q.x, q.y, z, time * 6 + p.spin);
      else if (p.kind === "grass") { ctx.beginPath(); ctx.arc(q.x, q.y, z * 0.45, 0, 7); ctx.fill(); }
      else { ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(time * 5 + p.spin); ctx.fillRect(-z / 2, -z / 3 * Math.abs(Math.cos(time * 7 + p.spin)), z, z * 0.66); ctx.restore(); }
      ctx.globalAlpha = 1;
    });
    pops.forEach(function (o) {
      var p = project(o.x, o.z, 0), f = o.t / 1.2, z = A.ease(Math.min(1, o.t * 6)) * (o.big ? 34 : 22);
      ctx.globalAlpha = clamp((1 - f) * 2.5, 0, 1); ctx.font = "900 " + z + "px ui-rounded, 'Trebuchet MS', sans-serif"; ctx.textAlign = "center"; ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(20,50,40,0.9)"; ctx.lineWidth = 6; ctx.strokeText(o.text, p.x, p.y - 30 - f * 34);
      ctx.fillStyle = o.big ? "#ffe04a" : "#ffffff"; ctx.fillText(o.text, p.x, p.y - 30 - f * 34); ctx.textAlign = "left"; ctx.globalAlpha = 1;
    });

    if (level !== "easy") {
      var wx = 10, wy = H * (H < 520 ? 0.2 : 0.135) + (H < 520 ? 0 : 6);
      ctx.fillStyle = "rgba(18,48,56,0.82)"; A.rounded(ctx, wx, wy, 108, 28, 14); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.font = "800 14px ui-rounded, 'Trebuchet MS', sans-serif";
      ctx.fillText("Wind " + (wind >= 0 ? "→ " : "← ") + Math.abs(wind).toFixed(1), wx + 13, wy + 19);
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
    drawTitle: drawTitle,
    autoSwing: autoSwing,
    nudgeAim: nudgeAim,
    // LB / RB jump the aim to the next target on that side
    snapAim: function (dir) {
      var best = null;
      TARGETS.forEach(function (t) { var a = clamp(t.x / t.z, -AIM_MAX, AIM_MAX); if ((a - aim) * dir > 0.4 && (best === null || (a - best) * dir < 0)) best = a; });
      if (best !== null) nudgeAim(best - aim);
    },
    aim: function () { return aim; },
    cancelSwing: function () { if (state === "charge") { pointer = null; state = "ready"; charging = false; power = 0; } },
    next: function () { if (running && state === "landed") nextBall(); },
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
