/* Shared artwork: textures, trees, clouds and the golfer.
 * Everything heavy is painted once into small off-screen pictures and reused, so phones stay fast. */
window.CampArt = (function () {
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function mix(a, b, t) { return a + (b - a) * t; }

  function layer(w, h, scale, paint) {
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * scale));
    c.height = Math.max(1, Math.round(h * scale));
    var x = c.getContext("2d");
    x.scale(scale, scale);
    paint(x, w, h);
    return c;
  }

  // Seamless speckle tiles for grass, gravel, turf and concrete.
  function tile(size, seed, paint) {
    var r = rng(seed);
    return layer(size, size, 1, function (x) { paint(x, size, r); });
  }
  function wrapDot(x, S, px, py, w, h, rot) {
    for (var ox = -S; ox <= S; ox += S) for (var oy = -S; oy <= S; oy += S) {
      if (px + ox < -12 || px + ox > S + 12 || py + oy < -12 || py + oy > S + 12) continue;
      x.save(); x.translate(px + ox, py + oy); x.rotate(rot || 0);
      x.beginPath(); x.ellipse(0, 0, w, h, 0, 0, 7); x.fill(); x.restore();
    }
  }
  var tiles = {
    grass: tile(160, 11, function (x, S, r) {
      for (var i = 0; i < 1500; i++) {
        x.strokeStyle = r() < 0.5 ? "rgba(24,70,20," + (0.08 + r() * 0.16) + ")" : "rgba(205,240,120," + (0.05 + r() * 0.14) + ")";
        x.lineWidth = 0.8 + r() * 0.7;
        var a = r() * S, b = r() * S;
        x.beginPath(); x.moveTo(a, b); x.lineTo(a + (r() - 0.5) * 3, b - 3 - r() * 4); x.stroke();
      }
    }),
    gravel: tile(150, 23, function (x, S, r) {
      x.fillStyle = "#5d4436"; x.fillRect(0, 0, S, S);
      var cols = ["#7d6152", "#8f7361", "#6a4e41", "#a08674", "#75584b", "#937a72", "#553d32"];
      for (var i = 0; i < 620; i++) {
        var a = r() * S, b = r() * S, w = 2.2 + r() * 3.2, h = w * (0.55 + r() * 0.35), t = r() * 3;
        x.fillStyle = "rgba(30,18,12,0.5)"; wrapDot(x, S, a + 0.8, b + 1.2, w, h, t);
        x.fillStyle = cols[Math.floor(r() * cols.length)]; wrapDot(x, S, a, b, w, h, t);
        x.fillStyle = "rgba(255,240,225,0.16)"; wrapDot(x, S, a - w * 0.2, b - h * 0.3, w * 0.5, h * 0.4, t);
      }
    }),
    turf: tile(120, 37, function (x, S, r) {
      for (var i = 0; i < 2400; i++) {
        x.fillStyle = r() < 0.55 ? "rgba(0,50,110," + (0.05 + r() * 0.12) + ")" : "rgba(190,240,255," + (0.05 + r() * 0.13) + ")";
        x.fillRect(r() * S, r() * S, 1 + r(), 1 + r() * 1.6);
      }
    }),
    concrete: tile(160, 51, function (x, S, r) {
      for (var i = 0; i < 1100; i++) {
        x.fillStyle = r() < 0.5 ? "rgba(90,70,45," + r() * 0.12 + ")" : "rgba(255,255,255," + r() * 0.16 + ")";
        x.fillRect(r() * S, r() * S, 1 + r() * 1.8, 1 + r() * 1.4);
      }
    })
  };
  function pattern(x, name) { return x.createPattern(tiles[name], "repeat"); }

  // Leafy trees, lit from the upper left. Each one is a 200 x 230 picture with the trunk base at (100, 222).
  function leafy(seed, dark, mid, light) {
    return layer(200, 230, 1.5, function (x) {
      var r = rng(seed);
      var tg = x.createLinearGradient(88, 0, 114, 0);
      tg.addColorStop(0, "#8a6242"); tg.addColorStop(0.5, "#65432b"); tg.addColorStop(1, "#3c2617");
      x.fillStyle = tg;
      x.beginPath(); x.moveTo(90, 224); x.quadraticCurveTo(95, 180, 93, 130); x.lineTo(108, 130);
      x.quadraticCurveTo(106, 185, 114, 224); x.closePath(); x.fill();
      var puffs = [];
      for (var i = 0; i < 17; i++) {
        var a = r() * 6.28, d = Math.sqrt(r()) * 1;
        puffs.push([100 + Math.cos(a) * d * 56, 92 + Math.sin(a) * d * 52, 24 + r() * 16]);
      }
      puffs.sort(function (p, q) { return q[1] - p[1]; });
      x.fillStyle = dark;
      puffs.forEach(function (p) { x.beginPath(); x.arc(p[0] + 4, p[1] + 8, p[2] + 3, 0, 7); x.fill(); });
      puffs.forEach(function (p) {
        var g = x.createRadialGradient(p[0] - p[2] * 0.4, p[1] - p[2] * 0.5, 2, p[0], p[1], p[2]);
        g.addColorStop(0, light); g.addColorStop(0.55, mid); g.addColorStop(1, dark);
        x.fillStyle = g; x.beginPath(); x.arc(p[0], p[1], p[2], 0, 7); x.fill();
      });
      x.globalCompositeOperation = "source-atop";
      for (i = 0; i < 420; i++) {
        var lx = 20 + r() * 160, ly = 14 + r() * 150, lit = (lx + ly) < 175 + r() * 70;
        x.fillStyle = lit ? "rgba(225,255,140," + (0.1 + r() * 0.26) + ")" : "rgba(10,45,16," + (0.08 + r() * 0.2) + ")";
        x.beginPath(); x.ellipse(lx, ly, 2 + r() * 3, 1.4 + r() * 1.8, r() * 3, 0, 7); x.fill();
      }
    });
  }
  function pine(seed) {
    return layer(200, 230, 1.5, function (x) {
      var r = rng(seed);
      x.fillStyle = "#54371f"; x.fillRect(94, 180, 13, 44);
      for (var k = 0; k < 6; k++) {
        var y = 190 - k * 30, w = 62 - k * 9;
        var g = x.createLinearGradient(100 - w, 0, 100 + w, 0);
        g.addColorStop(0, "#4f9a55"); g.addColorStop(0.45, "#2b6f3d"); g.addColorStop(1, "#143f25");
        x.fillStyle = g; x.beginPath(); x.moveTo(100, y - 58);
        x.lineTo(100 + w, y);
        for (var j = 6; j >= 0; j--) x.lineTo(100 - w + (j / 6) * 2 * w, y + (j % 2 ? 0 : 9) + r() * 3);
        x.closePath(); x.fill();
      }
    });
  }
  var trees = [
    leafy(1, "#1f5a2a", "#3d8c3a", "#8bcb55"), leafy(2, "#1c5230", "#35803f", "#76bd5a"),
    leafy(3, "#2b6327", "#559a35", "#a9d85a"), leafy(4, "#1a4a2b", "#2f7440", "#69ad55"),
    pine(5), leafy(6, "#27602b", "#478f3a", "#98d158")
  ];
  function tree(x, i, px, py, h, sway) {
    var w = h * 200 / 230;
    x.save(); x.translate(px, py);
    if (sway) x.transform(1, 0, sway, 1, 0, 0);
    x.drawImage(trees[((i % 6) + 6) % 6], -w / 2, -h * 222 / 230, w, h);
    x.restore();
  }
  function softShadow(x, px, py, rx, ry, a) {
    x.save(); x.translate(px, py); x.scale(rx, ry);
    var g = x.createRadialGradient(0, 0, 0.1, 0, 0, 1);
    g.addColorStop(0, "rgba(8,30,14," + a + ")"); g.addColorStop(0.6, "rgba(8,30,14," + a * 0.6 + ")"); g.addColorStop(1, "rgba(8,30,14,0)");
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore();
  }

  function makeCloud(seed) {
    return layer(260, 110, 1.4, function (x) {
      var r = rng(seed), p = [];
      for (var i = 0; i < 13; i++) p.push([38 + i * 15 + (r() - 0.5) * 10, 66 - Math.sin((i + 0.5) / 13 * Math.PI) * 24 * (0.6 + r() * 0.6), 17 + Math.sin((i + 0.5) / 13 * Math.PI) * 17]);
      x.fillStyle = "rgba(168,196,222,0.75)";
      p.forEach(function (q) { x.beginPath(); x.arc(q[0] + 2, q[1] + 8, q[2], 0, 7); x.fill(); });
      p.forEach(function (q) {
        var g = x.createRadialGradient(q[0] - 5, q[1] - 7, 2, q[0], q[1], q[2]);
        g.addColorStop(0, "#ffffff"); g.addColorStop(0.7, "rgba(255,255,255,0.95)"); g.addColorStop(1, "rgba(240,247,255,0.55)");
        x.fillStyle = g; x.beginPath(); x.arc(q[0], q[1], q[2], 0, 7); x.fill();
      });
    });
  }
  var clouds = [makeCloud(3), makeCloud(8), makeCloud(14)];
  function drawClouds(x, W, H, t) {
    var k = clamp(W / 700, 0.62, 1.25);
    for (var i = 0; i < 4; i++) {
      var w = (150 + (i * 53) % 90) * k, span = W + w * 2;
      var px = ((i * 0.29 * span + t * (3 + i * 1.3)) % span) - w;
      x.globalAlpha = 0.92 - i * 0.08;
      x.drawImage(clouds[i % 3], px, H * (0.035 + [0.06, 0.0, 0.1, 0.035][i]), w, w * 110 / 260);
    }
    x.globalAlpha = 1;
  }

  function limb(x, a, b, w, col) {
    x.strokeStyle = col; x.lineWidth = w; x.lineCap = "round";
    x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke();
  }
  // A camper at the tee. s: -1 = top of the backswing, 0 = ready, 1 = finish. The ball sits 34 units right of the feet.
  function golfer(x, px, py, u, s, t) {
    x.save(); x.translate(px, py); x.scale(u, u);
    softShadow(x, 4, 1, 26, 6, 0.42);
    var breathe = s === 0 ? Math.sin(t * 2.2) * 0.5 : 0;
    var turn = Math.abs(s), back = Math.max(0, -s), fin = Math.max(0, s);
    var hip = [-3 + fin * 3, -36], neck = [8 - turn * 4 + fin * 1, -62 + breathe - fin * 3];
    // legs
    limb(x, [hip[0] - 3, hip[1] + 4], [-9 + fin * 3, -17], 8.5, "#d79c74"); limb(x, [-9 + fin * 3, -17], [-9, -4], 7, "#e2aa82");
    limb(x, [hip[0] + 4, hip[1] + 4], [9, -17], 8.5, "#e2aa82"); limb(x, [9, -17], [7, -4], 7, "#eebb93");
    [[-8, 0], [9, 0]].forEach(function (f) {
      x.fillStyle = "#fff"; x.fillRect(f[0] - 4, f[1] - 9, 7, 5);
      x.fillStyle = "#e9503f"; x.beginPath(); x.ellipse(f[0] + 2, f[1] - 2, 8, 4, 0, 0, 7); x.fill();
      x.fillStyle = "#fff"; x.fillRect(f[0] - 6, f[1] + 0.6, 16, 1.8);
    });
    // shorts
    x.fillStyle = "#1f3657"; x.beginPath();
    x.moveTo(hip[0] - 10, hip[1] - 4); x.lineTo(hip[0] + 11, hip[1] - 4); x.lineTo(15, -19); x.lineTo(3, -18); x.lineTo(0, -25); x.lineTo(-4, -18); x.lineTo(-15, -19); x.closePath(); x.fill();
    // club behind the body near the top of the swing
    var sh = [neck[0] + 1, neck[1] + 5];
    var ha = 73 - (back * 188 + fin * 172), hl = 25 - turn * 3;
    var hand = [sh[0] + Math.cos(ha * Math.PI / 180) * hl, sh[1] + Math.sin(ha * Math.PI / 180) * hl];
    var ca = 63 - (back * 255 + fin * 285), cl = 41;
    if (s === 0) { ca = Math.atan2(-1 - hand[1], 33 - hand[0]) * 180 / Math.PI; cl = Math.hypot(33 - hand[0], -1 - hand[1]); }
    var head = [hand[0] + Math.cos(ca * Math.PI / 180) * cl, hand[1] + Math.sin(ca * Math.PI / 180) * cl];
    function club() {
      limb(x, hand, head, 2, "#e8eef3"); limb(x, hand, [mix(hand[0], head[0], 0.24), mix(hand[1], head[1], 0.24)], 3.4, "#23262b");
      x.save(); x.translate(head[0], head[1]); x.rotate(ca * Math.PI / 180);
      x.fillStyle = "#2f98d1"; x.beginPath(); x.ellipse(0, 1, 4, 6, 0, 0, 7); x.fill();
      x.fillStyle = "rgba(255,255,255,0.6)"; x.beginPath(); x.ellipse(-1, -1, 1.2, 2.4, 0, 0, 7); x.fill(); x.restore();
    }
    if (turn > 0.45) club();
    // far arm, shirt
    limb(x, [sh[0] - 1, sh[1] + 1], hand, 5.5, "#d79c74");
    var g = x.createLinearGradient(-14, 0, 18, 0);
    g.addColorStop(0, "#2ea58f"); g.addColorStop(0.55, "#4fd0b2"); g.addColorStop(1, "#8bead0");
    x.fillStyle = g; x.beginPath();
    x.moveTo(hip[0] - 11, hip[1] - 1); x.quadraticCurveTo(neck[0] - 20, neck[1] + 14, neck[0] - 9, neck[1] + 1);
    x.quadraticCurveTo(neck[0] + 2, neck[1] - 4, neck[0] + 9, neck[1] + 4); x.quadraticCurveTo(hip[0] + 19, hip[1] - 14, hip[0] + 12, hip[1] - 1);
    x.closePath(); x.fill();
    x.strokeStyle = "rgba(255,255,255,0.7)"; x.lineWidth = 1.8; x.beginPath(); x.arc(hip[0] + 2, hip[1] - 13, 4.2, 0, 7); x.stroke();
    // head and cap
    var hx = neck[0] + 5 - fin * 1, hy = neck[1] - 13;
    x.fillStyle = "#e2aa82"; x.fillRect(neck[0] - 3, neck[1] - 5, 7, 8);
    x.fillStyle = "#f0c33c"; x.beginPath(); x.arc(hx - 2.5, hy + 1.5, 12, 0, 7); x.fill();
    var sg = x.createRadialGradient(hx + 5, hy - 2, 2, hx + 2, hy, 13);
    sg.addColorStop(0, "#ffd9b8"); sg.addColorStop(1, "#e6ad83");
    x.fillStyle = sg; x.beginPath(); x.arc(hx + 2, hy + 1.5, 11, 0, 7); x.fill();
    x.fillStyle = "#e2a078"; x.beginPath(); x.arc(hx - 5, hy + 3, 2.8, 0, 7); x.fill();
    x.fillStyle = "#22313a"; x.beginPath(); x.ellipse(hx + 8, hy + 1.5, 1.4, 2.1, 0, 0, 7); x.fill();
    x.strokeStyle = "#b9604c"; x.lineWidth = 1.4; x.beginPath(); x.arc(hx + 7.4, hy + 5, 3, 0.3, 1.9); x.stroke();
    x.fillStyle = "rgba(240,110,90,0.35)"; x.beginPath(); x.arc(hx + 4.5, hy + 5, 2.4, 0, 7); x.fill();
    var cg = x.createLinearGradient(0, hy - 13, 0, hy);
    cg.addColorStop(0, "#ffe27a"); cg.addColorStop(1, "#f0a92a");
    x.fillStyle = cg; x.beginPath(); x.arc(hx + 0.5, hy - 1, 12.6, Math.PI * 1.02, Math.PI * 1.98); x.closePath(); x.fill();
    x.fillStyle = "#d98d18"; x.beginPath(); x.ellipse(hx + 13, hy - 1.6, 8.5, 2.5, 0.1, 0, 7); x.fill();
    x.fillStyle = "#fff4c4"; x.beginPath(); x.arc(hx + 0.5, hy - 13.4, 1.8, 0, 7); x.fill();
    // near arm on top
    if (turn <= 0.45) club();
    limb(x, [sh[0] - 3, sh[1] + 2], [mix(sh[0], hand[0], 0.45) - 2, mix(sh[1], hand[1], 0.45) + 1], 8.5, "#57d6b9");
    limb(x, [mix(sh[0], hand[0], 0.42) - 2, mix(sh[1], hand[1], 0.42) + 1], hand, 5.6, "#f0be97");
    x.fillStyle = "#fff"; x.beginPath(); x.arc(hand[0], hand[1], 3.8, 0, 7); x.fill();
    x.restore();
  }

  function golfBall(x, px, py, r, yellow, roll, dir) {
    var g = x.createRadialGradient(px - r * 0.35, py - r * 0.4, r * 0.08, px, py, r);
    g.addColorStop(0, "#ffffff"); g.addColorStop(0.5, yellow ? "#ffe94d" : "#f3f7fa"); g.addColorStop(1, yellow ? "#d99a08" : "#a9b9c6");
    x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
    if (r > 5) {
      x.save(); x.beginPath(); x.arc(px, py, r, 0, 7); x.clip(); x.translate(px, py); x.rotate(dir || 0);
      x.fillStyle = yellow ? "rgba(150,95,0,0.22)" : "rgba(70,95,115,0.22)";
      var st = r * 0.52, off = ((roll || 0) * r) % st;
      for (var a = -3; a <= 3; a++) for (var b = -2; b <= 2; b++) {
        var dx = a * st + off + (b & 1 ? st / 2 : 0), dy = b * st * 0.86;
        if (dx * dx + dy * dy < r * r * 0.86) { x.beginPath(); x.arc(dx, dy, r * 0.1, 0, 7); x.fill(); }
      }
      x.restore();
      x.fillStyle = "rgba(255,255,255,0.85)"; x.beginPath(); x.ellipse(px - r * 0.34, py - r * 0.42, r * 0.24, r * 0.15, -0.7, 0, 7); x.fill();
    }
  }

  function star(x, px, py, r, rot) {
    x.beginPath();
    for (var i = 0; i < 10; i++) { var a = rot + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; x.lineTo(px + Math.cos(a) * q, py + Math.sin(a) * q); }
    x.closePath(); x.fill();
  }
  function rounded(x, a, b, w, h, r) {
    x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r);
    x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
  }

  return { rng: rng, clamp: clamp, ease: ease, mix: mix, layer: layer, pattern: pattern, tree: tree, softShadow: softShadow,
    clouds: drawClouds, golfer: golfer, ball: golfBall, star: star, rounded: rounded };
})();
