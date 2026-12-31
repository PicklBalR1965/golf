window.MiniGolf = (function () {
  var canvas, ctx, W, H, dpr;
  var holeIndex = 0;
  var scores = [];
  var strokes = 0;
  var ball = { x: 0, y: 0, vx: 0, vy: 0, r: 8, sunk: false };
  var aiming = false;
  var aim = { x: 0, y: 0 };
  var pointerId = null;
  var running = false;
  var settled = true;
  var holeDone = false;
  var pickup = false;
  var particles = [];
  var time = 0;
  var view = { s: 1, ox: 0, oy: 0, rot: false };
  var onHoleEnd = null;
  var onCourseEnd = null;
  var message = "";

  function hole() { return window.CAMP_HOLES[holeIndex]; }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fitView();
  }

  function boundsOf(h) {
    if (h.shape.type === "circle") {
      return {
        minX: h.shape.cx - h.shape.r,
        maxX: h.shape.cx + h.shape.r,
        minY: h.shape.cy - h.shape.r,
        maxY: h.shape.cy + h.shape.r
      };
    }
    var xs = h.shape.points.map(function (p) { return p[0]; });
    var ys = h.shape.points.map(function (p) { return p[1]; });
    return { minX: Math.min.apply(null, xs), maxX: Math.max.apply(null, xs), minY: Math.min.apply(null, ys), maxY: Math.max.apply(null, ys) };
  }

  function fitView() {
    var h = hole();
    var b = boundsOf(h);
    view.rot = W > H * 1.12;
    var pad = 36;
    var worldW = (view.rot ? b.maxY - b.minY : b.maxX - b.minX) + pad * 2;
    var worldH = (view.rot ? b.maxX - b.minX : b.maxY - b.minY) + pad * 2 + 28;
    var s = Math.min((W - 16) / worldW, (H - 78) / worldH);
    view.s = s;
    if (view.rot) {
      view.ox = (W - (b.maxY - b.minY) * s) / 2 - b.minY * s;
      view.oy = (H - (b.maxX - b.minX) * s) / 2 - b.minX * s + 10;
    } else {
      view.ox = (W - (b.maxX + b.minX) * s) / 2;
      view.oy = (H - (b.maxY + b.minY) * s) / 2 + 12;
    }
  }

  function toScreen(x, y) {
    if (view.rot) return { x: view.ox + y * view.s, y: view.oy + x * view.s };
    return { x: view.ox + x * view.s, y: view.oy + y * view.s };
  }

  function toWorld(x, y) {
    if (view.rot) return { x: (y - view.oy) / view.s, y: (x - view.ox) / view.s };
    return { x: (x - view.ox) / view.s, y: (y - view.oy) / view.s };
  }

  function pointInPoly(x, y, pts) {
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      var hit = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-6) + xi);
      if (hit) inside = !inside;
    }
    return inside;
  }

  function closestOnSeg(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay;
    var t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return { x: ax + t * dx, y: ay + t * dy, tx: dx, ty: dy };
  }

  function insideGreen(x, y, inset) {
    var h = hole();
    inset = inset || 0;
    if (h.shape.type === "circle") {
      var dx = x - h.shape.cx, dy = y - h.shape.cy;
      return Math.hypot(dx, dy) <= h.shape.r - inset;
    }
    if (!pointInPoly(x, y, h.shape.points)) return false;
    if (inset <= 0) return true;
    var pts = h.shape.points;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      var c = closestOnSeg(x, y, a[0], a[1], b[0], b[1]);
      if (Math.hypot(x - c.x, y - c.y) < inset) return false;
    }
    return true;
  }

  function wallResolve() {
    var h = hole();
    var r = ball.r;
    if (h.shape.type === "circle") {
      var dx = ball.x - h.shape.cx, dy = ball.y - h.shape.cy;
      var d = Math.hypot(dx, dy) || 0.0001;
      var max = h.shape.r - r;
      if (d > max) {
        var nx = dx / d, ny = dy / d;
        ball.x = h.shape.cx + nx * max;
        ball.y = h.shape.cy + ny * max;
        var vn = ball.vx * nx + ball.vy * ny;
        if (vn > 0) {
          ball.vx -= 1.72 * vn * nx;
          ball.vy -= 1.72 * vn * ny;
          if (vn > 40) CampAudio.bounce();
        }
      }
      return;
    }
    var pts = h.shape.points;
    if (!pointInPoly(ball.x, ball.y, pts) || nearEdge(ball.x, ball.y, pts, r)) {
      var best = null, bestD = 1e9;
      for (var i = 0; i < pts.length; i++) {
        var a = pts[i], b = pts[(i + 1) % pts.length];
        var c = closestOnSeg(ball.x, ball.y, a[0], a[1], b[0], b[1]);
        var d = Math.hypot(ball.x - c.x, ball.y - c.y);
        if (d < bestD) { bestD = d; best = c; }
      }
      if (!best) return;
      var nx = ball.x - best.x, ny = ball.y - best.y;
      var len = Math.hypot(nx, ny) || 0.0001;
      nx /= len; ny /= len;
      if (!pointInPoly(ball.x, ball.y, pts)) { nx = -nx; ny = -ny; }
      if (bestD < r || !pointInPoly(ball.x, ball.y, pts)) {
        ball.x = best.x + nx * r;
        ball.y = best.y + ny * r;
        var vn = ball.vx * nx + ball.vy * ny;
        if (vn < 0) {
          ball.vx -= 1.72 * vn * nx;
          ball.vy -= 1.72 * vn * ny;
          if (vn < -40) CampAudio.bounce();
        }
      }
    }
  }

  function nearEdge(x, y, pts, r) {
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      var c = closestOnSeg(x, y, a[0], a[1], b[0], b[1]);
      if (Math.hypot(x - c.x, y - c.y) < r) return true;
    }
    return false;
  }

  function obstacleResolve(dt) {
    var obs = hole().obstacles || [];
    for (var i = 0; i < obs.length; i++) {
      var o = obs[i];
      if (o.type === "lighthouse" || o.type === "well") {
        var rad = o.r + ball.r;
        var dx = ball.x - o.x, dy = ball.y - o.y;
        var d = Math.hypot(dx, dy) || 0.0001;
        if (d < rad) {
          var nx = dx / d, ny = dy / d;
          ball.x = o.x + nx * rad;
          ball.y = o.y + ny * rad;
          var vn = ball.vx * nx + ball.vy * ny;
          if (vn < 0) {
            ball.vx -= 1.65 * vn * nx;
            ball.vy -= 1.65 * vn * ny;
            CampAudio.bounce();
          }
        }
      } else if (o.type === "block") {
        var left = o.x - o.w / 2 - ball.r;
        var right = o.x + o.w / 2 + ball.r;
        var top = o.y - o.h / 2 - ball.r;
        var bot = o.y + o.h / 2 + ball.r;
        if (ball.x > left && ball.x < right && ball.y > top && ball.y < bot) {
          var dl = ball.x - left, dr = right - ball.x, dt2 = ball.y - top, db = bot - ball.y;
          var m = Math.min(dl, dr, dt2, db);
          if (m === dl) { ball.x = left; ball.vx = -Math.abs(ball.vx) * 0.72; }
          else if (m === dr) { ball.x = right; ball.vx = Math.abs(ball.vx) * 0.72; }
          else if (m === dt2) { ball.y = top; ball.vy = -Math.abs(ball.vy) * 0.72; }
          else { ball.y = bot; ball.vy = Math.abs(ball.vy) * 0.72; }
          CampAudio.bounce();
        }
      } else if (o.type === "ramp") {
        if (ball.x > o.x && ball.x < o.x + o.w && ball.y > o.y && ball.y < o.y + o.h) {
          ball.vy -= 28 * dt;
          ball.vx *= 1 + 0.15 * dt;
        }
      }
    }
  }

  function cupCheck() {
    var c = hole().cup;
    var d = Math.hypot(ball.x - c.x, ball.y - c.y);
    var speed = Math.hypot(ball.vx, ball.vy);
    if (d < 13 && speed < 210) {
      ball.x = c.x; ball.y = c.y; ball.vx = 0; ball.vy = 0;
      ball.sunk = true;
      holeDone = true;
      settled = true;
      scores[holeIndex] = strokes;
      burst(c.x, c.y, strokes === 1 ? 90 : 42);
      sink = 1; ripple = 1;
      if (strokes === 1) CampAudio.ace(); else CampAudio.hole();
      message = strokes === 1 ? "HOLE IN ONE!" : strokes <= hole().par ? "Nice putt!" : "In the cup!";
      if (onHoleEnd) onHoleEnd(result());
    } else if (d < 16 && speed >= 210) {
      ball.vx *= 0.55;
      ball.vy *= 0.55;
    }
  }

  function burst(x, y, n) {
    for (var i = 0; i < n; i++) {
      particles.push({
        x: x, y: y,
        vx: (Math.random() - 0.5) * 180,
        vy: (Math.random() - 0.8) * 180,
        life: 0.8 + Math.random() * 0.6,
        color: ["#ffd23a", "#38c3f2", "#ff6a4d", "#ffffff", "#7be07a", "#d58bff"][i % 6],
        kind: i % 3 === 0,
        spin: Math.random() * 6
      });
    }
  }

  function result() {
    return {
      hole: holeIndex + 1,
      name: hole().name,
      par: hole().par,
      strokes: scores[holeIndex],
      ace: scores[holeIndex] === 1,
      pickup: pickup,
      total: scores.reduce(function (a, b) { return a + (b || 0); }, 0),
      last: holeIndex === window.CAMP_HOLES.length - 1
    };
  }

  function resetBall() {
    var t = hole().tee;
    ball.x = t.x; ball.y = t.y; ball.vx = 0; ball.vy = 0; ball.sunk = false;
    strokes = 0;
    settled = true;
    holeDone = false;
    pickup = false;
    aiming = false;
    message = "";
  }

  function loadHole(i) {
    padKey = ""; padHold = false; padPow = 0;
    holeIndex = i;
    resetBall();
    fitView();
    trailPts = []; sink = 0; ripple = 0;
  }

  function putt(dx, dy, power) {
    if (!settled || holeDone) return;
    var len = Math.hypot(dx, dy) || 1;
    var p = clamp(power, 0.08, 1);
    ball.vx = (dx / len) * p * 600;
    ball.vy = (dy / len) * p * 600;
    strokes += 1;
    settled = false;
    CampAudio.putt();
  }

  function autoPutt() {
    if (!settled || holeDone) return false;
    var c = hole().cup;
    var dx = c.x - ball.x, dy = c.y - ball.y;
    var dist = Math.hypot(dx, dy);
    var power = clamp(dist / 485, 0.14, 0.92);
    // Aim a little past the cup so a clean line can drop.
    putt(dx, dy, power);
    return true;
  }

  function step(dt) {
    time += dt;
    particles.forEach(function (p) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 220 * dt;
    });
    particles = particles.filter(function (p) { return p.life > 0; });
    // Looks only: rolling pattern, trail, and the ball dropping into the cup.
    var spd = Math.hypot(ball.vx, ball.vy);
    rollAmt += spd * dt / ball.r;
    if (!settled && spd > 30) { trailPts.push({ x: ball.x, y: ball.y }); if (trailPts.length > 16) trailPts.shift(); } else trailPts.shift();
    sink = Math.max(0, sink - dt * 3); ripple = Math.max(0, ripple - dt * 1.4);
    if (settled || holeDone) return;
    var steps = 3;
    var h = dt / steps;
    for (var s = 0; s < steps; s++) {
      ball.x += ball.vx * h;
      ball.y += ball.vy * h;
      ball.vx *= Math.pow(0.985, h * 60);
      ball.vy *= Math.pow(0.985, h * 60);
      var sp = Math.hypot(ball.vx, ball.vy);
      if (sp > 0) {
        var fr = 38 * h;
        ball.vx -= (ball.vx / sp) * Math.min(sp, fr);
        ball.vy -= (ball.vy / sp) * Math.min(sp, fr);
      }
      wallResolve();
      obstacleResolve(h);
      cupCheck();
      if (holeDone) return;
    }
    if (Math.hypot(ball.vx, ball.vy) < 8) {
      ball.vx = 0; ball.vy = 0; settled = true;
      if (!holeDone && strokes >= 8) {
        pickup = true;
        holeDone = true;
        scores[holeIndex] = 8;
        message = "Pickup! That's 8.";
        if (onHoleEnd) onHoleEnd(result());
      }
    }
  }

  // ---- Artwork. The course for each hole is painted once, then reused every frame. ----
  var A = window.CampArt, course = null, courseKey = "", sway = [], trailPts = [], sink = 0, rollAmt = 0, ripple = 0;

  function screenShape() {
    var h = hole(), out = [];
    if (h.shape.type === "circle") {
      for (var i = 0; i < 72; i++) { var a = i / 72 * Math.PI * 2, p = toScreen(h.shape.cx + Math.cos(a) * h.shape.r, h.shape.cy + Math.sin(a) * h.shape.r); out.push([p.x, p.y]); }
    } else h.shape.points.forEach(function (q) { var p = toScreen(q[0], q[1]); out.push([p.x, p.y]); });
    return out;
  }
  function trace(x, pts) { x.beginPath(); pts.forEach(function (p, i) { if (i) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); }); x.closePath(); }

  function paintBricks(x, pts, r) {
    var u = view.s, bw = 11 * u, area = 0, i;
    for (i = 0; i < pts.length; i++) { var a0 = pts[i], b0 = pts[(i + 1) % pts.length]; area += a0[0] * b0[1] - b0[0] * a0[1]; }
    var out = area > 0 ? 1 : -1;
    // cast shadow, then mortar bed
    x.save(); x.lineJoin = "round"; x.translate(4 * u, 7 * u); x.strokeStyle = "rgba(20,10,5,0.42)"; x.lineWidth = bw * 2.1; trace(x, pts); x.stroke(); x.restore();
    x.lineJoin = "miter"; x.strokeStyle = "#5e281d"; x.lineWidth = bw * 2.12; trace(x, pts); x.stroke();
    x.save(); x.translate(0, 3.2 * u); x.strokeStyle = "#4a1f17"; trace(x, pts); x.stroke(); x.restore();
    var cols = ["#c4553d", "#b34733", "#cf6547", "#a93f2e", "#bd4f39", "#d47052"];
    for (i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      if (len < 0.5) continue;
      var circ = pts.length > 40, n = circ ? 1 : Math.max(1, Math.round((len + bw) / (24 * u))), step = (circ ? len : (len + bw)) / n;
      x.save(); x.translate(a[0], a[1]); x.rotate(Math.atan2(dy, dx));
      for (var k = 0; k < n; k++) {
        if (circ && i % 2) continue;
        var bx = k * step + (circ ? 0 : 0), bl = (circ ? step * 2 : step) - 1.6 * u, by = out > 0 ? -bw : 0;
        x.fillStyle = cols[Math.floor(r() * cols.length)]; A.rounded(x, bx, by, bl, bw - 0.8 * u, 1.6 * u); x.fill();
        x.fillStyle = "rgba(255,225,200,0.28)"; x.fillRect(bx + 1.5 * u, by + 1 * u, bl - 3 * u, 1.6 * u);
        x.fillStyle = "rgba(60,14,6,0.2)"; x.fillRect(bx + 1.5 * u, by + bw - 3.2 * u, bl - 3 * u, 1.6 * u);
      }
      x.restore();
    }
  }

  function paintCourse(x) {
    var h = hole(), r = A.rng(200 + holeIndex * 31), pts = screenShape(), u = view.s, i;
    var xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    // lawn with mowing stripes
    var g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#8ccb4e"); g.addColorStop(0.5, "#62ae40"); g.addColorStop(1, "#43903a");
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.save(); x.rotate(-0.42); x.fillStyle = "rgba(235,255,160,0.13)";
    for (i = -20; i < 40; i += 2) x.fillRect(i * 38 - H * 0.4, -H, 38, H * 3 + W); x.restore();
    x.fillStyle = A.pattern(x, "grass"); x.fillRect(0, 0, W, H);
    // stone bed with an uneven edge
    var m = 42 * u;
    x.save(); x.beginPath();
    var bx = (x0 + x1) / 2, by = (y0 + y1) / 2, rx = (x1 - x0) / 2 + m, ry = (y1 - y0) / 2 + m;
    for (i = 0; i <= 80; i++) {
      var t = i / 80 * Math.PI * 2, c = Math.cos(t), q = Math.sin(t), e = 0.2;
      var wob = 1 + Math.sin(t * 7 + holeIndex) * 0.012 + Math.sin(t * 13) * 0.01;
      var px = bx + Math.sign(c) * Math.pow(Math.abs(c), e) * rx * wob, py = by + Math.sign(q) * Math.pow(Math.abs(q), e) * ry * wob;
      if (i) x.lineTo(px, py); else x.moveTo(px, py);
    }
    x.closePath();
    x.strokeStyle = "rgba(38,78,24,0.55)"; x.lineWidth = 9; x.stroke();
    x.fillStyle = A.pattern(x, "gravel"); x.fill(); x.clip();
    var gg = x.createLinearGradient(x0, y0, x1, y1); gg.addColorStop(0, "rgba(255,220,180,0.16)"); gg.addColorStop(1, "rgba(30,12,6,0.26)");
    x.fillStyle = gg; x.fillRect(0, 0, W, H); x.restore();

    paintBricks(x, pts, r);

    // blue turf
    x.save(); trace(x, pts); x.clip();
    var tg = x.createLinearGradient(x0, y0, x1, y1);
    tg.addColorStop(0, "#43c8f7"); tg.addColorStop(0.45, "#1fa9e6"); tg.addColorStop(1, "#0f83c6");
    x.fillStyle = tg; x.fillRect(x0, y0, x1 - x0, y1 - y0);
    x.fillStyle = A.pattern(x, "turf"); x.fillRect(x0, y0, x1 - x0, y1 - y0);
    x.lineJoin = "miter";
    x.save(); x.translate(3 * u, 4 * u); x.strokeStyle = "rgba(0,38,84,0.3)"; x.lineWidth = 9 * u; trace(x, pts); x.stroke(); x.restore();
    x.strokeStyle = "rgba(200,245,255,0.35)"; x.lineWidth = 2 * u; trace(x, pts); x.stroke();
    // leaf shade falling across one end
    var cx = r() < 0.5 ? x0 : x1, cy = y0 + (y1 - y0) * (0.25 + r() * 0.5);
    for (i = 0; i < 46; i++) {
      x.fillStyle = "rgba(0,40,92," + (0.05 + r() * 0.07) + ")";
      x.beginPath(); x.ellipse(cx + (r() - 0.5) * 150 * u, cy + (r() - 0.5) * 190 * u, (7 + r() * 17) * u, (5 + r() * 11) * u, r() * 3, 0, 7); x.fill();
    }
    // tee mat
    var tp = toScreen(h.tee.x, h.tee.y);
    x.fillStyle = "rgba(255,255,255,0.2)"; x.strokeStyle = "rgba(255,255,255,0.75)"; x.lineWidth = 2;
    A.rounded(x, tp.x - 17 * u, tp.y - 17 * u, 34 * u, 34 * u, 6 * u); x.fill(); x.stroke();
    x.restore();

    // trees, bushes and flowers around the edges, kept clear of the hole
    sway = [];
    var spots = [], size = A.clamp(Math.min(W, H) * 0.2, 74, 135);
    for (i = 0; i < 260 && spots.length < 26; i++) {
      var sx = r() * W, sy = r() * (H + size * 0.5), th = size * (0.72 + r() * 0.55);
      var clearX = sx > x0 - m - th * 0.4 && sx < x1 + m + th * 0.4, clearY = sy > y0 - m && sy - th < y1 + m;
      if (clearX && clearY) continue;
      if (spots.some(function (p) { return Math.hypot(p.x - sx, (p.y - sy) * 1.5) < size * 0.42; })) continue;
      spots.push({ x: sx, y: sy, h: th, k: Math.floor(r() * 6) });
    }
    spots.sort(function (p, q) { return p.y - q.y; });
    spots.forEach(function (p) {
      A.softShadow(x, p.x + p.h * 0.16, p.y + 1, p.h * 0.42, p.h * 0.12, 0.5);
      sway.push(p);
    });
    for (i = 0; i < 70; i++) {
      var fx = r() * W, fy = r() * H;
      if (fx > x0 - m * 1.15 && fx < x1 + m * 1.15 && fy > y0 - m * 1.15 && fy < y1 + m * 1.15) continue;
      var fc = ["#ffffff", "#ffe25a", "#ff8fb8", "#c9a4ff", "#ff9d5c"][i % 5];
      for (var k = 0; k < 5; k++) { x.fillStyle = fc; x.beginPath(); x.arc(fx + Math.cos(k * 1.257) * 2.4, fy + Math.sin(k * 1.257) * 2.4, 1.8, 0, 7); x.fill(); }
      x.fillStyle = "#f3a51c"; x.beginPath(); x.arc(fx, fy, 1.5, 0, 7); x.fill();
    }
    paintObstacles(x);
  }

  function boxCorners(ax, ay, w, h) { return [[ax, ay], [ax + w, ay], [ax + w, ay + h], [ax, ay + h]].map(function (q) { var p = toScreen(q[0], q[1]); return [p.x, p.y]; }); }
  function sprinkle(x, px, py, u, r) {
    for (var i = 0; i < 16; i++) {
      var a = i / 16 * 6.28, d = 0.82 + r() * 0.2;
      x.fillStyle = ["#3f8f35", "#5fb044", "#2f7a30"][i % 3]; x.beginPath(); x.ellipse(px + Math.cos(a) * 31 * u * d, py + Math.sin(a) * 15 * u * d, 7 * u, 5 * u, a, 0, 7); x.fill();
      if (i % 2) { x.fillStyle = ["#ff7fae", "#ffe25a", "#fff"][i % 3]; x.beginPath(); x.arc(px + Math.cos(a) * 30 * u * d, py + Math.sin(a) * 14 * u * d - 2 * u, 2.2 * u, 0, 7); x.fill(); }
    }
  }

  // Obstacles always stand upright on the screen, whichever way the hole is turned.
  function paintObstacles(x) {
    var u = view.s, r = A.rng(5);
    (hole().obstacles || []).forEach(function (o) {
      var p = toScreen(o.x, o.y), g, i;
      if (o.type === "lighthouse") {
        A.softShadow(x, p.x + 16 * u, p.y + 9 * u, 46 * u, 19 * u, 0.6);
        x.fillStyle = "#4c9a3c"; x.beginPath(); x.ellipse(p.x, p.y + 4 * u, 30 * u, 23 * u, 0, 0, 7); x.fill();
        sprinkle(x, p.x, p.y + 10 * u, 0.9 * u, r);
        var top = p.y - 62 * u, bot = p.y + 13 * u;
        g = x.createLinearGradient(p.x - 17 * u, 0, p.x + 17 * u, 0);
        g.addColorStop(0, "#ffffff"); g.addColorStop(0.5, "#f3efe2"); g.addColorStop(1, "#aeb4b4");
        x.fillStyle = g; x.beginPath(); x.moveTo(p.x - 17 * u, bot); x.lineTo(p.x - 10 * u, top); x.lineTo(p.x + 10 * u, top); x.lineTo(p.x + 17 * u, bot);
        x.quadraticCurveTo(p.x, bot + 6 * u, p.x - 17 * u, bot); x.fill();
        x.fillStyle = "rgba(150,166,172,0.5)";
        [0.2, 0.62].forEach(function (f) {
          var a = A.mix(top, bot, f), b = A.mix(top, bot, f + 0.17), wa = A.mix(10, 17, f) * u, wb = A.mix(10, 17, f + 0.17) * u;
          x.beginPath(); x.moveTo(p.x - wa, a); x.quadraticCurveTo(p.x, a + 4 * u, p.x + wa, a); x.lineTo(p.x + wb, b); x.quadraticCurveTo(p.x, b + 5 * u, p.x - wb, b); x.fill();
        });
        x.fillStyle = "#35525e"; A.rounded(x, p.x - 3.5 * u, bot - 14 * u, 7 * u, 13 * u, 3 * u); x.fill();
        x.fillStyle = "#2b3338"; x.fillRect(p.x - 13 * u, top - 3 * u, 26 * u, 4 * u);
        x.fillStyle = "#ffe27a"; x.fillRect(p.x - 7.5 * u, top - 15 * u, 15 * u, 12 * u);
        x.fillStyle = "rgba(43,51,56,0.9)"; [-7.5, -0.8, 6].forEach(function (d) { x.fillRect(p.x + d * u, top - 15 * u, 1.6 * u, 12 * u); });
        x.fillStyle = "#dfe4e2"; x.beginPath(); x.moveTo(p.x - 11 * u, top - 15 * u); x.quadraticCurveTo(p.x, top - 34 * u, p.x + 11 * u, top - 15 * u); x.fill();
        x.fillStyle = "#ffd23a"; x.beginPath(); x.arc(p.x, top - 26 * u, 2.4 * u, 0, 7); x.fill();
      } else if (o.type === "well") {
        A.softShadow(x, p.x + 15 * u, p.y + 10 * u, 48 * u, 21 * u, 0.6);
        var yb = p.y + 16 * u, yt = p.y - 10 * u, rw = 28 * u;
        g = x.createLinearGradient(p.x - rw, 0, p.x + rw, 0); g.addColorStop(0, "#e36a58"); g.addColorStop(0.45, "#bf3d33"); g.addColorStop(1, "#76201d");
        x.fillStyle = g; x.beginPath(); x.moveTo(p.x - rw, yt); x.lineTo(p.x - rw, yb - 6 * u); x.quadraticCurveTo(p.x, yb + 14 * u, p.x + rw, yb - 6 * u); x.lineTo(p.x + rw, yt); x.fill();
        x.strokeStyle = "rgba(255,215,190,0.4)"; x.lineWidth = 1.2 * u;
        for (i = 1; i < 4; i++) { var yy = yt + i * 7 * u; x.beginPath(); x.moveTo(p.x - rw, yy); x.quadraticCurveTo(p.x, yy + 17 * u, p.x + rw, yy); x.stroke(); }
        for (i = -3; i < 4; i++) for (var k = 0; k < 3; k++) { var sx = p.x + (i * 9 + (k % 2) * 4.5) * u, yy2 = yt + (k * 7 + 7.5 - Math.abs(i) * 1.1) * u; x.beginPath(); x.moveTo(sx, yy2); x.lineTo(sx, yy2 + 6 * u); x.stroke(); }
        x.fillStyle = "#e88372"; x.beginPath(); x.ellipse(p.x, yt, rw, 11 * u, 0, 0, 7); x.fill();
        g = x.createRadialGradient(p.x, yt + 4 * u, 2, p.x, yt, rw * 0.8); g.addColorStop(0, "#1d6d9a"); g.addColorStop(1, "#15202a");
        x.fillStyle = g; x.beginPath(); x.ellipse(p.x, yt, rw * 0.78, 7.6 * u, 0, 0, 7); x.fill();
        [-1, 1].forEach(function (s) { x.fillStyle = s < 0 ? "#d6493d" : "#97291f"; x.fillRect(p.x + s * 22 * u - 2.6 * u, yt - 34 * u, 5.2 * u, 36 * u); });
        x.fillStyle = "#c9a26a"; x.fillRect(p.x - 0.8 * u, yt - 32 * u, 1.6 * u, 20 * u);
        g = x.createLinearGradient(0, yt - 15 * u, 0, yt - 5 * u); g.addColorStop(0, "#c08a50"); g.addColorStop(1, "#7a5230");
        x.fillStyle = g; x.beginPath(); x.moveTo(p.x - 6 * u, yt - 14 * u); x.lineTo(p.x + 6 * u, yt - 14 * u); x.lineTo(p.x + 4.6 * u, yt - 4 * u); x.lineTo(p.x - 4.6 * u, yt - 4 * u); x.fill();
        var rt = yt - 58 * u, rb = yt - 30 * u;
        g = x.createLinearGradient(p.x - 36 * u, 0, p.x + 36 * u, 0); g.addColorStop(0, "#a97750"); g.addColorStop(0.5, "#7e5436"); g.addColorStop(1, "#4d3120");
        x.fillStyle = g; x.beginPath(); x.moveTo(p.x - 24 * u, rt); x.lineTo(p.x + 24 * u, rt); x.lineTo(p.x + 38 * u, rb); x.lineTo(p.x - 38 * u, rb); x.fill();
        x.strokeStyle = "rgba(40,22,12,0.5)"; x.lineWidth = 1.2 * u;
        for (i = 1; i < 4; i++) { var ry = A.mix(rt, rb, i / 4), wd = A.mix(24, 38, i / 4) * u; x.beginPath(); x.moveTo(p.x - wd, ry); x.lineTo(p.x + wd, ry); x.stroke(); }
        for (i = -4; i <= 4; i++) { x.beginPath(); x.moveTo(p.x + i * 5.4 * u, rt); x.lineTo(p.x + i * 8.4 * u, rb); x.stroke(); }
        x.fillStyle = "#c23a31"; x.fillRect(p.x - 38 * u, rb, 76 * u, 3 * u);
      } else if (o.type === "ramp") {
        var c = boxCorners(o.x, o.y, o.w, o.h), lo = toScreen(o.x + o.w / 2, o.y + o.h), hi = toScreen(o.x + o.w / 2, o.y);
        x.save(); x.translate(5 * u, 9 * u); x.fillStyle = "rgba(0,34,74,0.42)"; trace(x, c); x.fill(); x.restore();
        x.save(); x.translate(0, 5 * u); x.fillStyle = "#a39a86"; trace(x, c); x.fill(); x.restore();
        x.fillStyle = "#e6dcc4"; trace(x, c); x.fill();
        g = x.createLinearGradient(lo.x, lo.y, hi.x, hi.y); g.addColorStop(0, "#0d79ba"); g.addColorStop(0.75, "#4bcbf8"); g.addColorStop(1, "#b9efff");
        var ci = boxCorners(o.x + 6, o.y + 6, o.w - 12, o.h - 12);
        x.save(); x.fillStyle = g; trace(x, ci); x.fill(); x.fillStyle = A.pattern(x, "turf"); x.fill(); x.restore();
        x.strokeStyle = "rgba(255,255,255,0.8)"; x.lineWidth = 3.4 * u; x.lineCap = "round"; x.lineJoin = "round";
        for (i = 0; i < 3; i++) {
          var yy3 = o.y + o.h - 24 - i * 17, a1 = toScreen(o.x + o.w / 2 - 13, yy3), a2 = toScreen(o.x + o.w / 2, yy3 - 9), a3 = toScreen(o.x + o.w / 2 + 13, yy3);
          x.globalAlpha = 0.45 + i * 0.22; x.beginPath(); x.moveTo(a1.x, a1.y); x.lineTo(a2.x, a2.y); x.lineTo(a3.x, a3.y); x.stroke();
        }
        x.globalAlpha = 1;
        x.fillStyle = "#1c5a37"; trace(x, boxCorners(o.x, o.y + o.h - 11, o.w, 11)); x.fill();
        for (i = 0; i < 9; i++) { var d = toScreen(o.x + 8 + i * (o.w - 16) / 8, o.y + o.h - 5.5); x.fillStyle = ["#fff", "#ffd23a", "#ff7a5c"][i % 3]; x.beginPath(); x.arc(d.x, d.y, 2.7 * u, 0, 7); x.fill(); }
      } else if (o.type === "block") {
        var b = boxCorners(o.x - o.w / 2, o.y - o.h / 2, o.w, o.h);
        x.save(); x.translate(4 * u, 8 * u); x.fillStyle = "rgba(0,34,74,0.42)"; trace(x, b); x.fill(); x.restore();
        x.save(); x.translate(0, 4.5 * u); x.fillStyle = "#6d2c20"; trace(x, b); x.fill(); x.restore();
        x.fillStyle = "#c9583f"; trace(x, b); x.fill();
        x.save(); trace(x, b); x.clip();
        g = x.createLinearGradient(b[0][0], b[0][1], b[2][0], b[2][1]); g.addColorStop(0, "rgba(255,220,190,0.4)"); g.addColorStop(1, "rgba(70,15,5,0.3)"); x.fillStyle = g; x.fillRect(b[0][0], b[0][1], b[2][0] - b[0][0], b[2][1] - b[0][1]);
        x.restore();
        x.strokeStyle = "rgba(94,40,29,0.9)"; x.lineWidth = 1.8 * u;
        for (i = 1; i < 3; i++) { var m1 = toScreen(o.x - o.w / 2 + o.w * i / 3, o.y - o.h / 2), m2 = toScreen(o.x - o.w / 2 + o.w * i / 3, o.y + o.h / 2); x.beginPath(); x.moveTo(m1.x, m1.y); x.lineTo(m2.x, m2.y); x.stroke(); }
      } else if (o.type === "flag") {
        A.softShadow(x, p.x + 5 * u, p.y + 2 * u, 15 * u, 5 * u, 0.5);
      }
    });
    // the cup
    var c0 = toScreen(hole().cup.x, hole().cup.y), cr = 10.5 * u;
    x.strokeStyle = "rgba(255,255,255,0.85)"; x.lineWidth = 2.2 * u; x.beginPath(); x.arc(c0.x, c0.y, cr + 1.6 * u, 0, 7); x.stroke();
    var cg = x.createLinearGradient(0, c0.y - cr, 0, c0.y + cr); cg.addColorStop(0, "#03131d"); cg.addColorStop(1, "#2b5468");
    x.fillStyle = cg; x.beginPath(); x.arc(c0.x, c0.y, cr, 0, 7); x.fill();
  }

  // A flag that ripples in the breeze. The pole foot is at (px, py).
  function flagPole(px, py, h, w, colA, colB, label) {
    ctx.save();
    var sg = ctx.createLinearGradient(px, py, px + h * 0.5, py + h * 0.2); sg.addColorStop(0, "rgba(0,30,66,0.4)"); sg.addColorStop(1, "rgba(0,30,66,0)");
    ctx.strokeStyle = sg; ctx.lineWidth = 3 * view.s; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + h * 0.5, py + h * 0.2); ctx.stroke();
    ctx.lineCap = "round"; ctx.strokeStyle = "#9fb0b8"; ctx.lineWidth = 3.4 * view.s; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - h); ctx.stroke();
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.8 * view.s; ctx.beginPath(); ctx.moveTo(px - 0.5, py); ctx.lineTo(px - 0.5, py - h); ctx.stroke();
    var n = 9, fh = w * 0.66, i, up = [], dn = [];
    for (i = 0; i <= n; i++) {
      var f = i / n, wv = Math.sin(time * 5 - f * 4.4) * 3.2 * f * view.s, hh = fh * (1 - f * 0.22);
      up.push([px + f * w, py - h + (fh - hh) / 2 + wv]); dn.unshift([px + f * w, py - h + (fh + hh) / 2 + wv]);
    }
    var g = ctx.createLinearGradient(px, 0, px + w, 0); g.addColorStop(0, colB); g.addColorStop(0.35, colA); g.addColorStop(0.65, colB); g.addColorStop(1, colA);
    ctx.fillStyle = g; trace(ctx, up.concat(dn)); ctx.fill();
    if (label) { ctx.fillStyle = "#fff"; ctx.font = "900 " + fh * 0.72 + "px ui-rounded, 'Trebuchet MS', sans-serif"; ctx.textAlign = "center"; ctx.fillText(label, px + w * 0.45, py - h + fh * 0.76 + Math.sin(time * 5 - 2) * 1.4 * view.s); ctx.textAlign = "left"; }
    ctx.fillStyle = "#ffd23a"; ctx.beginPath(); ctx.arc(px, py - h - 1, 2.6 * view.s, 0, 7); ctx.fill();
    ctx.restore();
  }

  function drawCupAndBall() {
    var c = toScreen(hole().cup.x, hole().cup.y), b = toScreen(ball.x, ball.y), u = view.s;
    if (ripple > 0) {
      var f = 1 - ripple;
      ctx.strokeStyle = "rgba(255,232,110," + ripple + ")"; ctx.lineWidth = 5 * ripple * u;
      ctx.beginPath(); ctx.arc(c.x, c.y, (12 + f * 46) * u, 0, 7); ctx.stroke();
    }
    trailPts.forEach(function (p, i) {
      var q = toScreen(p.x, p.y); ctx.globalAlpha = (i / trailPts.length) * 0.28; ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(q.x, q.y, ball.r * u * (0.3 + 0.6 * i / trailPts.length), 0, 7); ctx.fill();
    });
    ctx.globalAlpha = 1;
    var br = Math.max(6.5, ball.r * 1.06 * u);
    if (!ball.sunk) {
      A.softShadow(ctx, b.x + br * 0.4, b.y + br * 0.6, br * 1.25, br * 0.85, 0.6);
      var dir = view.rot ? Math.atan2(ball.vx, ball.vy) : Math.atan2(ball.vy, ball.vx);
      A.ball(ctx, b.x, b.y, br, false, rollAmt, dir);
      if (settled && !aiming && !holeDone) {
        var pu = (time * 0.9) % 1; ctx.strokeStyle = "rgba(255,255,255," + 0.7 * (1 - pu) + ")"; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(b.x, b.y, br + 2 + pu * 12, 0, 7); ctx.stroke();
      }
    } else if (sink > 0) {
      ctx.save(); ctx.beginPath(); ctx.arc(c.x, c.y, 10.5 * u, 0, 7); ctx.clip(); ctx.globalAlpha = sink;
      A.ball(ctx, c.x, c.y + (1 - sink) * 5 * u, br * (0.55 + 0.45 * sink), false, rollAmt, 0); ctx.restore();
    }
    var lift = ball.sunk ? (1 - sink) * 0 : 0;
    flagPole(c.x, c.y - lift, 40 * u, 25 * u, "#ff6a4d", "#d93a2b", String(holeIndex + 1));
    (hole().obstacles || []).forEach(function (o) { if (o.type === "flag") { var p = toScreen(o.x, o.y); flagPole(p.x, p.y, 34 * u, 20 * u, "#ffe04a", "#eeaa1c"); } });
  }

  // Full power is a pull this many screen pixels long, so it always fits under the ball.
  function fullPull() { return clamp(Math.min(W, H) * 0.23, 70, 110); }

  function drawAim() {
    if (!aiming || !settled) return;
    var b = toScreen(ball.x, ball.y);
    var dx = ball.x - aim.x, dy = ball.y - aim.y;
    var dist = Math.hypot(dx, dy);
    var power = clamp(dist * view.s / fullPull(), 0, 1);
    var len = Math.hypot(dx, dy) || 1;
    var ex = ball.x + (dx / len) * (40 + power * 90);
    var ey = ball.y + (dy / len) * (40 + power * 90);
    var e = toScreen(ex, ey);
    var hue = 130 - power * 125, a = toScreen(aim.x, aim.y), dx2 = e.x - b.x, dy2 = e.y - b.y, L = Math.hypot(dx2, dy2) || 1;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255,255,255,0.45)"; ctx.lineWidth = 3; ctx.setLineDash([2, 8]); ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(a.x, a.y); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.beginPath(); ctx.arc(a.x, a.y, 9, 0, 7); ctx.fill();
    for (var q = 14 + (time * 34) % 15; q < L - 8; q += 15) {
      var f = q / L; ctx.fillStyle = "rgba(0,34,74,0.3)"; ctx.beginPath(); ctx.arc(b.x + dx2 * f + 1, b.y + dy2 * f + 2, 4, 0, 7); ctx.fill();
      ctx.fillStyle = "hsl(" + hue + ",95%," + (88 - f * 26) + "%)"; ctx.beginPath(); ctx.arc(b.x + dx2 * f, b.y + dy2 * f, 3 + f * 1.6, 0, 7); ctx.fill();
    }
    ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(Math.atan2(dy2, dx2)); ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-8, -9); ctx.lineTo(-3, 0); ctx.lineTo(-8, 9); ctx.closePath();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 4; ctx.stroke(); ctx.fillStyle = "hsl(" + hue + ",92%,52%)"; ctx.fill(); ctx.restore();
  }

  function drawWorld() {
    var key = holeIndex + ":" + W + "x" + H + "x" + dpr;
    if (key !== courseKey) { courseKey = key; course = A.layer(W, H, dpr, paintCourse); }
    ctx.drawImage(course, 0, 0, W, H);
    drawCupAndBall();
    drawAim();
    sway.forEach(function (t, i) { A.tree(ctx, t.k, t.x, t.y, t.h, Math.sin(time * 1.1 + i * 1.7) * 0.018); });
    // slow cloud shadows drifting over everything
    for (var k = 0; k < 2; k++) {
      var cw = Math.max(W, 420) * 0.5, cx = ((time * 11 + k * (W + cw * 2) * 0.55) % (W + cw * 2)) - cw;
      A.softShadow(ctx, cx, H * (0.3 + k * 0.42), cw * 0.6, H * 0.13, 0.13);
    }
    particles.forEach(function (p) {
      var s = toScreen(p.x, p.y), z = 7 * clamp(p.life * 1.6, 0.2, 1);
      ctx.globalAlpha = clamp(p.life * 1.6, 0, 1); ctx.fillStyle = p.color;
      if (p.kind) A.star(ctx, s.x, s.y, z, time * 5 + p.spin);
      else { ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(p.spin + time * 6); ctx.fillRect(-z / 2, -z * 0.32 * Math.abs(Math.cos(time * 8 + p.spin)), z, z * 0.64); ctx.restore(); }
      ctx.globalAlpha = 1;
    });
  }

  function onPointerDown(e) {
    if (!running || !settled || holeDone) return;
    if (aiming && pointerId === "pad") padOff();
    CampAudio.unlock();
    var rect = canvas.getBoundingClientRect();
    var w = toWorld(e.clientX - rect.left, e.clientY - rect.top);
    if (Math.hypot(w.x - ball.x, w.y - ball.y) < 46) {
      aiming = true;
      pointerId = e.pointerId;
      aim.x = w.x; aim.y = w.y;
      canvas.setPointerCapture(e.pointerId);
    }
  }

  function onPointerMove(e) {
    if (!aiming || e.pointerId !== pointerId) return;
    var rect = canvas.getBoundingClientRect();
    var w = toWorld(e.clientX - rect.left, e.clientY - rect.top);
    aim.x = w.x; aim.y = w.y;
  }

  function onPointerUp(e) {
    if (!aiming || (pointerId !== null && e.pointerId !== pointerId)) return;
    var dx = ball.x - aim.x, dy = ball.y - aim.y;
    var dist = Math.hypot(dx, dy);
    aiming = false;
    pointerId = null;
    if (dist * view.s > 10) putt(dx, dy, clamp(dist * view.s / fullPull(), 0.1, 1));
  }

  // ---- Controller: point the stick to aim, hold A for power, let go to putt. ----
  var padDir = { x: 0, y: -1 }, padPow = 0, padUp = 1, padHold = false, padKey = "";
  function padOff() { if (pointerId === "pad") { aiming = false; pointerId = null; } padHold = false; padPow = 0; }
  // stick: {x, y} on the screen, turn: small left/right changes, hold: is A down, cancel: B pressed
  function padStep(dt, stick, turn, hold, cancel) {
    if (!running || !settled || holeDone) { padOff(); return; }
    if (aiming && pointerId !== "pad") return;               // a finger or mouse is aiming
    var key = holeIndex + ":" + strokes, b = toScreen(ball.x, ball.y), m = Math.hypot(stick.x, stick.y), L;
    if (key !== padKey) {                                    // new shot: start by facing the cup
      padKey = key; padHold = false; padPow = 0;
      var c = toScreen(hole().cup.x, hole().cup.y); L = Math.hypot(c.x - b.x, c.y - b.y) || 1;
      padDir = { x: (c.x - b.x) / L, y: (c.y - b.y) / L };
    }
    if (m > 0.6) {                                           // ease toward the stick so aiming feels steady
      var want = Math.atan2(stick.y, stick.x), now = Math.atan2(padDir.y, padDir.x), d = Math.atan2(Math.sin(want - now), Math.cos(want - now));
      now += d * Math.min(1, dt * 7); padDir = { x: Math.cos(now), y: Math.sin(now) };
    }
    if (turn) { var a = Math.atan2(padDir.y, padDir.x) + turn * dt * 0.7; padDir = { x: Math.cos(a), y: Math.sin(a) }; }
    if (cancel && padHold) { padHold = false; padPow = 0; padWait = true; }
    if (!hold) padWait = false;
    if (hold && !padWait) {
      if (!padHold) { padHold = true; padPow = 0; padUp = 1; CampAudio.unlock(); }
      padPow += padUp * dt * 0.62;
      if (padPow >= 1) { padPow = 1; padUp = -1; } else if (padPow <= 0) { padPow = 0; padUp = 1; }
    }
    var dist = Math.max(0.5, padPow * fullPull()), w = toWorld(b.x - padDir.x * dist, b.y - padDir.y * dist);
    aiming = true; pointerId = "pad"; aim.x = w.x; aim.y = w.y;
    if (!hold && padHold) { padHold = false; aiming = false; pointerId = null; if (padPow > 0.04) putt(ball.x - aim.x, ball.y - aim.y, clamp(padPow, 0.1, 1)); padPow = 0; }
  }
  var padWait = false;

  function start(hooks) {
    onHoleEnd = hooks && hooks.onHoleEnd;
    onCourseEnd = hooks && hooks.onCourseEnd;
    scores = window.CAMP_HOLES.map(function () { return 0; });
    running = true;
    loadHole(0);
  }

  function stop() {
    running = false;
    aiming = false;
  }

  function nextHole() {
    if (holeIndex >= window.CAMP_HOLES.length - 1) {
      if (onCourseEnd) onCourseEnd(courseResult());
      return false;
    }
    loadHole(holeIndex + 1);
    return true;
  }

  function courseResult() {
    var total = scores.reduce(function (a, b) { return a + b; }, 0);
    var par = window.CAMP_HOLES.reduce(function (a, h) { return a + h.par; }, 0);
    return { scores: scores.slice(), total: total, par: par, vs: total - par };
  }

  function bind(c) {
    canvas = c;
    ctx = canvas.getContext("2d");
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", function () { aiming = false; pointerId = null; });
    window.addEventListener("resize", function () { if (canvas) resize(); });
    resize();
  }

  return {
    bind: bind,
    resize: resize,
    start: start,
    stop: stop,
    step: step,
    draw: drawWorld,
    nextHole: nextHole,
    loadHole: loadHole,
    autoPutt: autoPutt,
    pad: padStep,
    padOff: padOff,
    isRunning: function () { return running; },
    isSettled: function () { return settled; },
    isHoleDone: function () { return holeDone; },
    holeIndex: function () { return holeIndex; },
    strokes: function () { return strokes; },
    scores: function () { return scores.slice(); },
    message: function () { return message; },
    current: hole,
    ballScreen: function () {
      var p = toScreen(ball.x, ball.y);
      var rect = canvas.getBoundingClientRect();
      return { x: rect.left + p.x, y: rect.top + p.y };
    },
    cupScreen: function () {
      var c = hole().cup;
      var p = toScreen(c.x, c.y);
      var rect = canvas.getBoundingClientRect();
      return { x: rect.left + p.x, y: rect.top + p.y };
    },
    courseResult: courseResult,
    result: result
  };
})();
