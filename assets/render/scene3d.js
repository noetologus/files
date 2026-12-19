/* U3VE generic 3D renderer.
   Accepts a scene of meshes, lines, points and arrows. Knows nothing about
   mathematics; it only projects and draws primitives. */
(function (global) {
  "use strict";
  var STOPS = [[0, [9, 40, 58]], [0.28, [20, 120, 150]], [0.52, [46, 200, 220]], [0.76, [94, 242, 255]], [1, [255, 201, 143]]];
  function lerp(a, b, t) { return a + (b - a) * t; }
  function colorAt(t) {
    t = Math.max(0, Math.min(1, t));
    for (var i = 1; i < STOPS.length; i++) if (t <= STOPS[i][0]) {
      var a = STOPS[i - 1], b = STOPS[i], k = (t - a[0]) / (b[0] - a[0] || 1);
      return [Math.round(lerp(a[1][0], b[1][0], k)), Math.round(lerp(a[1][1], b[1][1], k)), Math.round(lerp(a[1][2], b[1][2], k))];
    }
    return STOPS[STOPS.length - 1][1];
  }
  function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }

  function Scene3D(canvas, opts) {
    this.canvas = canvas; this.ctx = canvas.getContext("2d");
    this.opts = opts || {};
    this.yaw = this.opts.yaw != null ? this.opts.yaw : -0.62;
    this.pitch = this.opts.pitch != null ? this.opts.pitch : 0.95;
    this.zoom = 1; this.scaleFactor = this.opts.scale || 1;
    this.auto = this.opts.auto !== false; this.mode = "solid";
    this.scene = null; this.dirty = true; this.running = false; this._frame = 0;
    this._bind(); this.resize(); this.start();
  }
  Scene3D.prototype.resize = function () {
    var dpr = Math.min(window.devicePixelRatio || 1, 2), r = this.canvas.getBoundingClientRect();
    this.w = Math.max(2, r.width); this.h = Math.max(2, r.height);
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); this.dirty = true;
  };
  Scene3D.prototype.setScene = function (s) { this.scene = s; this.dirty = true; };
  Scene3D.prototype.setAuto = function (v) { this.auto = !!v; };
  Scene3D.prototype.setMode = function (m) { this.mode = m; this.dirty = true; };
  Scene3D.prototype.reset = function () { this.yaw = this.opts.yaw != null ? this.opts.yaw : -0.62; this.pitch = this.opts.pitch != null ? this.opts.pitch : 0.95; this.zoom = 1; this.dirty = true; };
  Scene3D.prototype._bind = function () {
    var self = this, drag = false, lx = 0, ly = 0;
    this.canvas.addEventListener("pointerdown", function (e) { drag = true; lx = e.clientX; ly = e.clientY; self.canvas.setPointerCapture(e.pointerId); });
    this.canvas.addEventListener("pointermove", function (e) {
      if (!drag) return; var dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
      self.yaw += dx * 0.008; self.pitch = Math.max(0.18, Math.min(1.5, self.pitch + dy * 0.006)); self.dirty = true;
    });
    this.canvas.addEventListener("pointerup", function () { drag = false; });
    this.canvas.addEventListener("pointercancel", function () { drag = false; });
    this.canvas.addEventListener("wheel", function (e) { e.preventDefault(); self.zoom = Math.max(0.45, Math.min(2.6, self.zoom * (e.deltaY > 0 ? 0.92 : 1.08))); self.dirty = true; }, { passive: false });
    window.addEventListener("resize", function () { self.resize(); });
  };
  Scene3D.prototype.start = function () {
    if (this.running) return; this.running = true; var self = this;
    function loop() {
      if (!self.running) return;
      self._frame++;
      if (self.auto) { self.yaw += 0.0022; self.dirty = true; }
      if (self.dirty && (self._frame % 2 === 0 || !self.auto)) { self.draw(); self.dirty = false; }
      self.raf = requestAnimationFrame(loop);
    }
    this.raf = requestAnimationFrame(loop);
  };
  Scene3D.prototype.stop = function () { this.running = false; if (this.raf) cancelAnimationFrame(this.raf); };

  Scene3D.prototype.draw = function () {
    var ctx = this.ctx, w = this.w, h = this.h;
    ctx.clearRect(0, 0, w, h);
    var bg = ctx.createRadialGradient(w * 0.5, h * 0.52, 10, w * 0.5, h * 0.52, Math.max(w, h) * 0.72);
    bg.addColorStop(0, "rgba(31,182,201,.12)"); bg.addColorStop(0.55, "rgba(10,30,42,.08)"); bg.addColorStop(1, "rgba(3,7,11,0)");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    var s = this.scene; if (!s) return;
    var b = s.bounds || { x: [-1, 1], y: [-1, 1], z: [0, 1] };
    var cx = (b.x[0] + b.x[1]) / 2, cy = (b.y[0] + b.y[1]) / 2;
    var hx = Math.max(1e-9, (b.x[1] - b.x[0]) / 2), hy = Math.max(1e-9, (b.y[1] - b.y[0]) / 2);
    var zmin = b.z[0], zmax = b.z[1], hz = Math.max(1e-9, zmax - zmin);
    var scale = Math.min(w, h) * 0.40 * this.zoom * this.scaleFactor;
    var scx = w * 0.5, scy = h * 0.55;
    var yaw = this.yaw, pitch = this.pitch, cw = Math.cos(yaw), sw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    function proj(p) {
      var nx = (p[0] - cx) / hx, ny = (p[1] - cy) / hy, nz = (p[2] - zmin) / hz * 1.15;
      var x1 = nx * cw - ny * sw, y1 = nx * sw + ny * cw;
      var y2 = y1 * cp + nz * sp, z2 = y1 * sp - nz * cp;
      var persp = 3.1 / (3.1 + z2 * 0.85);
      return { x: scx + x1 * scale * persp, y: scy - y2 * scale * persp, d: z2, inv: 1 / (3.1 + z2 * 0.85) };
    }
    function rot3(p) {
      var nx = (p[0] - cx) / hx, ny = (p[1] - cy) / hy, nz = (p[2] - zmin) / hz * 1.15;
      var x1 = nx * cw - ny * sw, y1 = nx * sw + ny * cw;
      return [x1, y1 * cp + nz * sp, y1 * sp - nz * cp];
    }
    function rotN(n) {
      var x1 = n[0] * cw - n[1] * sw, y1 = n[0] * sw + n[1] * cw;
      return [x1, y1 * cp + n[2] * sp, y1 * sp - n[2] * cp];
    }
    function viewXY(p) {
      var nx = (p[0] - cx) / hx, ny = (p[1] - cy) / hy, nz = (p[2] - zmin) / hz * 1.15;
      var x1 = nx * cw - ny * sw, y1 = nx * sw + ny * cw;
      return [x1, y1 * cp + nz * sp];
    }
    // floor grid
    ctx.lineWidth = 1;
    for (var g = 0; g <= 8; g++) {
      var t = g / 8 * 2 - 1;
      var a = proj([cx - hx, cy + t * hy, zmin]), bb = proj([cx + hx, cy + t * hy, zmin]);
      var c = proj([cx + t * hx, cy - hy, zmin]), d = proj([cx + t * hx, cy + hy, zmin]);
      ctx.strokeStyle = "rgba(94,242,255,.06)";
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(bb.x, bb.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke();
    }
    var prims = [];
    function pushMesh(m) {
      var verts = m.vertices, faces = m.faces, opacity = m.opacity != null ? m.opacity : 0.8;
      var projv = verts.map(proj);
      for (var i = 0; i < faces.length; i++) {
        var f = faces[i], pts = [], depth = 0, zt = 0, ok = true;
        for (var k = 0; k < f.length; k++) { var pv = projv[f[k]]; if (!pv || !isFinite(pv.x) || !isFinite(pv.y)) { ok = false; break; } pts.push(pv); depth += pv.d; zt += (verts[f[k]][2] - zmin) / hz; }
        if (!ok) continue;
        if (m.cull && f.length === 3) {
          var va = viewXY(verts[f[0]]), vb = viewXY(verts[f[1]]), vc = viewXY(verts[f[2]]);
          var ux = vb[0] - va[0], uy = vb[1] - va[1], vx = vc[0] - va[0], vy = vc[1] - va[1];
          if (ux * vy - uy * vx < 0) continue;
        }
        prims.push({ kind: "face", pts: pts, depth: depth / f.length, t: zt / f.length, color: m.colorMode === "solid" ? (m.color || "#5ef2ff") : null, opacity: opacity });
      }
    }
    var useZ = this.mode !== "wire" && (s.meshes || []).some(function (m) { return m.zbuffer; });
    var zMeshes = [], otherMeshes = [];
    (s.meshes || []).forEach(function (m) { if (useZ && m.zbuffer) zMeshes.push(m); else otherMeshes.push(m); });
    if (useZ && zMeshes.length) {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr));
      if (!this._zb || this._zb.W !== W || this._zb.H !== H) {
        var oc = document.createElement("canvas"); oc.width = W; oc.height = H;
        var octx = oc.getContext("2d");
        this._zb = { W: W, H: H, canvas: oc, ctx: octx, img: octx.createImageData(W, H), zbuf: new Float32Array(W * H) };
      }
      var zb = this._zb, data = zb.img.data, zbuf = zb.zbuf;
      data.fill(0); zbuf.fill(-Infinity);
      var rasterTri = function (a, b, c, col) {
        var ax = a.x * dpr, ay = a.y * dpr, bx = b.x * dpr, by = b.y * dpr, cx = c.x * dpr, cy = c.y * dpr;
        var minx = Math.max(0, Math.floor(Math.min(ax, bx, cx))), maxx = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
        var miny = Math.max(0, Math.floor(Math.min(ay, by, cy))), maxy = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
        var den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
        if (Math.abs(den) < 1e-9) return;
        var r = col[0], g = col[1], bl = col[2];
        for (var py = miny; py <= maxy; py++) {
          var yy = py + 0.5;
          for (var px = minx; px <= maxx; px++) {
            var xx = px + 0.5;
            var wa = ((by - cy) * (xx - cx) + (cx - bx) * (yy - cy)) / den;
            var wb = ((cy - ay) * (xx - cx) + (ax - cx) * (yy - cy)) / den;
            var wc = 1 - wa - wb;
            if (wa < -0.03 || wb < -0.03 || wc < -0.03) continue;
            var inv = wa * a.inv + wb * b.inv + wc * c.inv;
            var idx = py * W + px;
            if (inv > zbuf[idx]) { zbuf[idx] = inv; var o = idx * 4; data[o] = r; data[o + 1] = g; data[o + 2] = bl; data[o + 3] = 255; }
          }
        }
      };
      zMeshes.forEach(function (m) {
        var verts = m.vertices, faces = m.faces, projv = verts.map(proj);
        for (var i = 0; i < faces.length; i++) {
          var f = faces[i], pts = [];
          for (var k = 0; k < f.length; k++) { var pv = projv[f[k]]; if (!pv || !isFinite(pv.x) || !isFinite(pv.y)) { pts = null; break; } pts.push(pv); }
          if (!pts) continue;
          var A0 = verts[f[0]], B0 = verts[f[1]], C0 = verts[f[2]], r0 = rot3(A0), r1 = rot3(B0), r2 = rot3(C0);
          var nx, ny, nz;
          if (m.normals && m.normals[i]) {
            var rn = rotN(m.normals[i]); nx = rn[0]; ny = rn[1]; nz = rn[2];
          } else {
            var A = verts[f[0]], B = verts[f[1]], C = verts[f[2]], ra = rot3(A), rb = rot3(B), rc = rot3(C);
            var ux = rb[0] - ra[0], uy = rb[1] - ra[1], uz = rb[2] - ra[2], vx = rc[0] - ra[0], vy = rc[1] - ra[1], vz = rc[2] - ra[2];
            nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
          }
          var nl = Math.hypot(nx, ny, nz) || 1;
          var dot = (nx * -0.4 + ny * 0.6 + nz * -0.7) / nl;
          var shade = 0.32 + 0.68 * Math.abs(dot);
          var col = [Math.round(8 + 92 * shade), Math.round(64 + 126 * shade), Math.round(88 + 118 * shade)];
          if (pts.length === 3) rasterTri(pts[0], pts[1], pts[2], col);
          else if (pts.length === 4) { rasterTri(pts[0], pts[1], pts[2], col); rasterTri(pts[0], pts[2], pts[3], col); }
        }
      });
      // Close sub-pixel cracks between adjacent triangles without filling large holes.
      for (var pass = 0; pass < 2; pass++) {
        var snap = new Uint8ClampedArray(data);
        for (var hy = 1; hy < H - 1; hy++) for (var hx = 1; hx < W - 1; hx++) {
          var hi = (hy * W + hx) * 4;
          if (snap[hi + 3] !== 0) continue;
          var rr = 0, gg = 0, bb = 0, nn = 0;
          for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            var ji = ((hy + dy) * W + (hx + dx)) * 4;
            if (snap[ji + 3]) { rr += snap[ji]; gg += snap[ji + 1]; bb += snap[ji + 2]; nn++; }
          }
          if (nn >= 3) { data[hi] = rr / nn; data[hi + 1] = gg / nn; data[hi + 2] = bb / nn; data[hi + 3] = 255; }
        }
      }
      zb.ctx.putImageData(zb.img, 0, 0);
      ctx.drawImage(zb.canvas, 0, 0, w, h);
    }
    (useZ ? otherMeshes : (s.meshes || [])).forEach(pushMesh);
    (s.lines || []).forEach(function (l) {
      var pts = l.points, prev = null;
      for (var i = 0; i < pts.length; i++) {
        var p = proj(pts[i]); if (!p || !isFinite(p.x) || !isFinite(p.y)) { prev = null; continue; }
        if (prev) prims.push({ kind: "line", a: prev, b: p, depth: (prev.d + p.d) / 2, color: l.color || "#5ef2ff", width: l.width || 1.4, dash: l.dash, glow: l.glow });
        prev = p;
      }
    });
    (s.arrows || []).forEach(function (a) {
      var p = proj(a.from), q = proj(a.to);
      if (!p || !q || !isFinite(p.x) || !isFinite(q.x)) return;
      prims.push({ kind: "arrow", a: p, b: q, depth: (p.d + q.d) / 2, color: a.color || "#5ef2ff" });
    });
    (s.points || []).forEach(function (pts) {
      (pts.points || []).forEach(function (pt) {
        var p = proj(pt); if (!p || !isFinite(p.x)) return;
        prims.push({ kind: "point", p: p, depth: p.d, color: pts.color || "#ffd9a0", size: pts.size || 4 });
      });
    });
    prims.sort(function (a, b) { return b.depth - a.depth; });
    for (var i = 0; i < prims.length; i++) {
      var pr = prims[i];
      if (pr.kind === "face") {
        var col = pr.color ? pr.color : rgba(colorAt(pr.t), 0.95);
        ctx.beginPath(); ctx.moveTo(pr.pts[0].x, pr.pts[0].y);
        for (var k2 = 1; k2 < pr.pts.length; k2++) ctx.lineTo(pr.pts[k2].x, pr.pts[k2].y);
        ctx.closePath();
        if (this.mode === "wire") { ctx.strokeStyle = pr.color ? pr.color : rgba(colorAt(pr.t), 0.55); ctx.lineWidth = 0.55; ctx.stroke(); }
        else { ctx.fillStyle = pr.color ? hexA(pr.color, pr.opacity) : rgba(colorAt(pr.t), pr.opacity); ctx.fill(); ctx.strokeStyle = pr.color ? hexA(pr.color, 0.35) : rgba(colorAt(pr.t), 0.3); ctx.lineWidth = 0.45; ctx.stroke(); }
      } else if (pr.kind === "line") {
        ctx.save();
        ctx.strokeStyle = pr.color; ctx.lineWidth = pr.width;
        if (pr.glow) { ctx.shadowColor = pr.color; ctx.shadowBlur = 12; }
        if (pr.dash) ctx.setLineDash(pr.dash);
        ctx.beginPath(); ctx.moveTo(pr.a.x, pr.a.y); ctx.lineTo(pr.b.x, pr.b.y); ctx.stroke();
        ctx.restore();
      } else if (pr.kind === "arrow") {
        ctx.strokeStyle = pr.color; ctx.fillStyle = pr.color; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(pr.a.x, pr.a.y); ctx.lineTo(pr.b.x, pr.b.y); ctx.stroke();
        var ang = Math.atan2(pr.b.y - pr.a.y, pr.b.x - pr.a.x), sz = 4.2;
        ctx.beginPath(); ctx.moveTo(pr.b.x, pr.b.y);
        ctx.lineTo(pr.b.x - sz * Math.cos(ang - 0.42), pr.b.y - sz * Math.sin(ang - 0.42));
        ctx.lineTo(pr.b.x - sz * Math.cos(ang + 0.42), pr.b.y - sz * Math.sin(ang + 0.42));
        ctx.closePath(); ctx.fill();
      } else if (pr.kind === "point") {
        ctx.save(); ctx.shadowColor = pr.color; ctx.shadowBlur = 12; ctx.fillStyle = pr.color;
        ctx.beginPath(); ctx.arc(pr.p.x, pr.p.y, pr.size, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
    }
    // Holographic scenes carry their axes in a DOM overlay so labels never
    // collide with the projected surface.
    if (!s.holo) {
      ctx.font = "9px 'IBM Plex Mono', monospace"; ctx.fillStyle = "rgba(138,162,179,.85)";
      var la = proj([b.x[1], b.y[0], zmin]), lb = proj([b.x[0], b.y[1], zmin]);
      ctx.fillText((s.axes && s.axes.x) || "x", la.x + 5, la.y + 11);
      ctx.fillText((s.axes && s.axes.y) || "y", lb.x - 46, lb.y + 4);
      ctx.fillStyle = "rgba(94,242,255,.8)"; ctx.fillText((s.axes && s.axes.z) || "z", 14, 18);
    }
    if (!prims.length && !(useZ && zMeshes.length)) { ctx.fillStyle = "rgba(138,162,179,.5)"; ctx.font = "11px 'IBM Plex Mono', monospace"; ctx.fillText("no drawable primitives", w / 2 - 60, h / 2); }
  };
  function hexA(hex, a) {
    if (hex[0] !== "#") return hex;
    var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    return "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }
  global.Scene3D = Scene3D;
})(window);
