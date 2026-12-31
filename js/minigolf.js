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
  var trees = [];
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

  function applyWorld() {
    ctx.translate(view.ox, view.oy);
    ctx.scale(view.s, view.s);
    if (view.rot) ctx.transform(0, 1, 1, 0, 0, 0);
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
      burst(c.x, c.y, strokes === 1 ? 46 : 22);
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
        color: ["#f0b429", "#2f98a1", "#e25b3a", "#ffffff", "#6fbf4a"][i % 5]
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
    holeIndex = i;
    resetBall();
    fitView();
    seedTrees();
  }

  function seedTrees() {
    trees = [];
    for (var i = 0; i < 18; i++) {
      trees.push({
        x: (i * 97) % 360,
        y: (i * 53) % 620,
        s: 10 + (i % 5) * 3,
        hue: i % 2 ? "#2f7a34" : "#3d8f3a"
      });
    }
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

  function drawBrickPath(pts) {
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = "#7a3426";
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = "#c45a42";
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 214, 186, 0.35)";
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 9]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawGreen() {
    var h = hole();
    ctx.save();
    applyWorld();
    if (h.shape.type === "circle") {
      ctx.beginPath();
      ctx.arc(h.shape.cx, h.shape.cy, h.shape.r + 8, 0, Math.PI * 2);
      ctx.fillStyle = "#8d3d2c";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(h.shape.cx, h.shape.cy, h.shape.r + 5, 0, Math.PI * 2);
      ctx.fillStyle = "#c45a42";
      ctx.fill();
      var g = ctx.createRadialGradient(h.shape.cx - 20, h.shape.cy - 30, 10, h.shape.cx, h.shape.cy, h.shape.r);
      g.addColorStop(0, "#6fd4f5");
      g.addColorStop(1, "#1f9fd0");
      ctx.beginPath();
      ctx.arc(h.shape.cx, h.shape.cy, h.shape.r, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
    } else {
      var pts = h.shape.points;
      drawBrickPath(pts);
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      var b = boundsOf(h);
      var g2 = ctx.createLinearGradient(b.minX, b.minY, b.maxX, b.maxY);
      g2.addColorStop(0, "#63d0f4");
      g2.addColorStop(1, "#1c97c8");
      ctx.fillStyle = g2;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.lineWidth = 6;
      for (var sy = b.minY; sy < b.maxY; sy += 18) {
        ctx.beginPath();
        ctx.moveTo(b.minX, sy);
        ctx.lineTo(b.maxX, sy);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function drawObstacles() {
    var obs = hole().obstacles || [];
    ctx.save();
    applyWorld();
    obs.forEach(function (o) {
      if (o.type === "lighthouse") {
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.beginPath();
        ctx.ellipse(o.x + 3, o.y + 16, 30, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#6aa84f";
        ctx.beginPath();
        ctx.ellipse(o.x, o.y + 12, 28, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f7f3e8";
        ctx.beginPath();
        ctx.moveTo(o.x - 14, o.y + 18);
        ctx.lineTo(o.x - 9, o.y - 28);
        ctx.lineTo(o.x + 9, o.y - 28);
        ctx.lineTo(o.x + 14, o.y + 18);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#d9d2c0";
        ctx.fillRect(o.x - 11, o.y - 10, 22, 5);
        ctx.fillRect(o.x - 12, o.y + 4, 24, 5);
        ctx.fillStyle = "#2b2b2b";
        ctx.beginPath();
        ctx.moveTo(o.x - 13, o.y - 28);
        ctx.lineTo(o.x, o.y - 46);
        ctx.lineTo(o.x + 13, o.y - 28);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#f0b429";
        ctx.beginPath();
        ctx.arc(o.x, o.y - 30, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (o.type === "well") {
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.beginPath();
        ctx.ellipse(o.x + 3, o.y + 14, 32, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#8a2f2a";
        ctx.beginPath();
        ctx.ellipse(o.x, o.y + 10, 30, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#c4453c";
        ctx.fillRect(o.x - 24, o.y - 12, 48, 24);
        ctx.fillStyle = "#6b3a22";
        ctx.beginPath();
        ctx.moveTo(o.x - 34, o.y - 12);
        ctx.lineTo(o.x, o.y - 40);
        ctx.lineTo(o.x + 34, o.y - 12);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#3a2418";
        ctx.fillRect(o.x - 3, o.y - 34, 6, 22);
        ctx.fillStyle = "#2a1a12";
        ctx.beginPath();
        ctx.ellipse(o.x, o.y - 2, 12, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (o.type === "ramp") {
        ctx.fillStyle = "#d9c7a2";
        ctx.fillRect(o.x, o.y, o.w, o.h);
        var rg = ctx.createLinearGradient(o.x, o.y + o.h, o.x, o.y);
        rg.addColorStop(0, "#1f8fbf");
        rg.addColorStop(1, "#6fd4f5");
        ctx.fillStyle = rg;
        ctx.fillRect(o.x + 6, o.y + 6, o.w - 12, o.h - 12);
        ctx.fillStyle = "#1f5a32";
        ctx.fillRect(o.x, o.y + o.h - 10, o.w, 10);
        for (var i = 0; i < 8; i++) {
          ctx.fillStyle = ["#f0b429", "#e25b3a", "#2f98a1", "#ffffff"][i % 4];
          ctx.beginPath();
          ctx.arc(o.x + 12 + i * 14, o.y + o.h - 5, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (o.type === "block") {
        ctx.fillStyle = "#c9b48a";
        ctx.fillRect(o.x - o.w / 2, o.y - o.h / 2, o.w, o.h);
        ctx.strokeStyle = "#8d3d2c";
        ctx.lineWidth = 3;
        ctx.strokeRect(o.x - o.w / 2, o.y - o.h / 2, o.w, o.h);
      } else if (o.type === "flag") {
        ctx.strokeStyle = "#f4f0e4";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(o.x, o.y + 16);
        ctx.lineTo(o.x, o.y - 16);
        ctx.stroke();
        ctx.fillStyle = "#f0d24a";
        ctx.beginPath();
        ctx.moveTo(o.x, o.y - 16);
        ctx.lineTo(o.x + 16, o.y - 10);
        ctx.lineTo(o.x, o.y - 4);
        ctx.fill();
      }
    });
    ctx.restore();
  }

  function drawCupAndBall() {
    var c = toScreen(hole().cup.x, hole().cup.y);
    ctx.fillStyle = "#16343a";
    ctx.beginPath();
    ctx.arc(c.x, c.y, 9 * view.s / 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f4f0e4";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(c.x, c.y - 28 * view.s);
    ctx.stroke();
    ctx.fillStyle = "#e25b3a";
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - 28 * view.s);
    ctx.lineTo(c.x + 16 * view.s, c.y - 22 * view.s);
    ctx.lineTo(c.x, c.y - 16 * view.s);
    ctx.fill();

    if (!ball.sunk) {
      var b = toScreen(ball.x, ball.y);
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.beginPath();
      ctx.ellipse(b.x + 2, b.y + 4, 8 * view.s, 4 * view.s, 0, 0, Math.PI * 2);
      ctx.fill();
      var g = ctx.createRadialGradient(b.x - 2, b.y - 2, 1, b.x, b.y, 8 * view.s);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(1, "#d9dde2");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, Math.max(6, ball.r * view.s), 0, Math.PI * 2);
      ctx.fill();
    }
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
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(e.x, e.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = power > 0.75 ? "#e25b3a" : "#f0b429";
    ctx.beginPath();
    ctx.arc(e.x, e.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawWorld() {
    var lawn = ctx.createLinearGradient(0, 0, 0, H);
    lawn.addColorStop(0, "#6faf4e");
    lawn.addColorStop(1, "#4e8a38");
    ctx.fillStyle = lawn;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "#7a5434";
    ctx.fillRect(0, 0, W, H);
    for (var i = 0; i < 120; i++) {
      ctx.fillStyle = i % 2 ? "rgba(90,58,32,0.28)" : "rgba(150,104,58,0.22)";
      ctx.fillRect((i * 53) % W, (i * 79) % H, 16, 7);
    }
    ctx.fillStyle = "rgba(79, 138, 56, 0.55)";
    ctx.fillRect(0, 0, W, 28);
    ctx.fillRect(0, H - 28, W, 28);

    trees.forEach(function (t, i) {
      var p = toScreen(t.x - 40, t.y - 40);
      var sway = Math.sin(time * 1.4 + i) * 2.4;
      var sc = Math.max(0.7, view.s);
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      ctx.beginPath();
      ctx.ellipse(p.x + 4, p.y + 16 * sc, 14 * sc, 5 * sc, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#6b4424";
      ctx.fillRect(p.x - 3 * sc, p.y, 6 * sc, 18 * sc);
      ctx.fillStyle = t.hue;
      ctx.beginPath();
      ctx.arc(p.x + sway, p.y - 6 * sc, t.s * sc * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#4ea046";
      ctx.beginPath();
      ctx.arc(p.x + sway - 8 * sc, p.y + 2, t.s * sc * 0.62, 0, Math.PI * 2);
      ctx.arc(p.x + sway + 7 * sc, p.y + 1, t.s * sc * 0.55, 0, Math.PI * 2);
      ctx.fill();
    });

    drawGreen();
    drawObstacles();
    drawCupAndBall();
    drawAim();

    particles.forEach(function (p) {
      var s = toScreen(p.x, p.y);
      ctx.globalAlpha = clamp(p.life, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(s.x, s.y, 6, 6);
      ctx.globalAlpha = 1;
    });
  }

  function onPointerDown(e) {
    if (!running || !settled || holeDone) return;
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
