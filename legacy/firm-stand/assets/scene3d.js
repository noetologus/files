/* U3VE-mini: a small, dependency-free 3D surface renderer.
   It receives only a surface description and knows nothing about the domain. */
(function (global) {
  "use strict";

  var STOPS = [
    [0.00, [9, 40, 58]],
    [0.28, [20, 120, 150]],
    [0.52, [46, 200, 220]],
    [0.76, [94, 242, 255]],
    [1.00, [255, 201, 143]]
  ];
  function lerp(a, b, t) { return a + (b - a) * t; }
  function colorAt(t) {
    t = Math.max(0, Math.min(1, t));
    for (var i = 1; i < STOPS.length; i++) {
      if (t <= STOPS[i][0]) {
        var a = STOPS[i - 1], b = STOPS[i];
        var k = (t - a[0]) / (b[0] - a[0] || 1);
        return [Math.round(lerp(a[1][0], b[1][0], k)), Math.round(lerp(a[1][1], b[1][1], k)), Math.round(lerp(a[1][2], b[1][2], k))];
      }
    }
    return STOPS[STOPS.length - 1][1];
  }
  function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }

  function Scene3D(canvas, opts) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.opts = opts || {};
    this.yaw = this.opts.yaw != null ? this.opts.yaw : -0.62;
    this.pitch = this.opts.pitch != null ? this.opts.pitch : 0.92;
    this.zoom = 1;
    this.scaleFactor = this.opts.scale || 1;
    this.auto = this.opts.auto !== false;
    this.mode = "surface";
    this.surface = null;
    this.dirty = true;
    this.running = false;
    this._frame = 0;
    this._bind();
    this.resize();
    this.start();
  }

  Scene3D.prototype.resize = function () {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var r = this.canvas.getBoundingClientRect();
    this.w = Math.max(2, r.width);
    this.h = Math.max(2, r.height);
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.dirty = true;
  };

  Scene3D.prototype.setSurface = function (s) {
    this.surface = s;
    this.dirty = true;
  };
  Scene3D.prototype.setAuto = function (v) { this.auto = !!v; };
  Scene3D.prototype.setMode = function (m) { this.mode = m; this.dirty = true; };
  Scene3D.prototype.reset = function () {
    this.yaw = this.opts.yaw != null ? this.opts.yaw : -0.62;
    this.pitch = this.opts.pitch != null ? this.opts.pitch : 0.92;
    this.zoom = 1; this.dirty = true;
  };

  Scene3D.prototype._bind = function () {
    var self = this, dragging = false, lx = 0, ly = 0;
    this.canvas.addEventListener("pointerdown", function (e) {
      dragging = true; lx = e.clientX; ly = e.clientY;
      self.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      var dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      self.yaw += dx * 0.008;
      self.pitch = Math.max(0.25, Math.min(1.45, self.pitch + dy * 0.006));
      self.dirty = true;
    });
    this.canvas.addEventListener("pointerup", function () { dragging = false; });
    this.canvas.addEventListener("pointercancel", function () { dragging = false; });
    this.canvas.addEventListener("wheel", function (e) {
      e.preventDefault();
      self.zoom = Math.max(0.55, Math.min(2.2, self.zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
      self.dirty = true;
    }, { passive: false });
    window.addEventListener("resize", function () { self.resize(); });
  };

  Scene3D.prototype.start = function () {
    if (this.running) return;
    this.running = true;
    var self = this;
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

  Scene3D.prototype._project = function (x, y, z, scale, cx, cy) {
    var cyaw = Math.cos(this.yaw), syaw = Math.sin(this.yaw);
    var x1 = x * cyaw - y * syaw;
    var y1 = x * syaw + y * cyaw;
    var cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    var y2 = y1 * cp - z * sp;
    var z2 = y1 * sp + z * cp;
    var persp = 3.1 / (3.1 + z2 * 0.85);
    return { x: cx + x1 * scale * persp, y: cy - y2 * scale * persp, d: z2, s: persp };
  };

  Scene3D.prototype.draw = function () {
    var ctx = this.ctx, w = this.w, h = this.h;
    ctx.clearRect(0, 0, w, h);

    // atmosphere
    var bg = ctx.createRadialGradient(w * 0.5, h * 0.52, 10, w * 0.5, h * 0.52, Math.max(w, h) * 0.72);
    bg.addColorStop(0, "rgba(31,182,201,.14)");
    bg.addColorStop(0.5, "rgba(10,30,42,.10)");
    bg.addColorStop(1, "rgba(3,7,11,0)");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

    var s = this.surface;
    if (!s) return;
    var nx = s.x.length, ny = s.y.length;
    if (!nx || !ny) return;

    var zmin = Infinity, zmax = -Infinity;
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var v = s.z[j][i];
      if (isFinite(v)) { if (v < zmin) zmin = v; if (v > zmax) zmax = v; }
    }
    if (!isFinite(zmin)) { zmin = 0; zmax = 1; }
    if (zmax - zmin < 1e-9) { zmax = zmin + 1; }

    var scale = Math.min(w, h) * 0.37 * this.zoom * this.scaleFactor;
    var cx = w * 0.5, cy = h * 0.54;

    var proj = [];
    for (var jj = 0; jj < ny; jj++) {
      var row = [];
      for (var ii = 0; ii < nx; ii++) {
        var u = nx > 1 ? ii / (nx - 1) * 2 - 1 : 0;
        var vv = ny > 1 ? jj / (ny - 1) * 2 - 1 : 0;
        var zz = (s.z[jj][ii] - zmin) / (zmax - zmin) * 1.15;
        row.push(this._project(u, vv, zz, scale, cx, cy));
      }
      proj.push(row);
    }

    // floor grid
    ctx.lineWidth = 1;
    var gridN = 8;
    for (var g = 0; g <= gridN; g++) {
      var t = g / gridN * 2 - 1;
      var a = this._project(-1, t, 0, scale, cx, cy);
      var b = this._project(1, t, 0, scale, cx, cy);
      var c = this._project(t, -1, 0, scale, cx, cy);
      var d = this._project(t, 1, 0, scale, cx, cy);
      ctx.strokeStyle = "rgba(94,242,255,.075)";
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke();
    }

    // surface quads, painter's algorithm
    var quads = [];
    for (var qj = 0; qj < ny - 1; qj++) {
      for (var qi = 0; qi < nx - 1; qi++) {
        var p00 = proj[qj][qi], p10 = proj[qj][qi + 1], p11 = proj[qj + 1][qi + 1], p01 = proj[qj + 1][qi];
        var depth = (p00.d + p10.d + p11.d + p01.d) / 4;
        var zt = ((s.z[qj][qi] + s.z[qj][qi + 1] + s.z[qj + 1][qi] + s.z[qj + 1][qi + 1]) / 4 - zmin) / (zmax - zmin);
        quads.push({ p: [p00, p10, p11, p01], d: depth, t: zt });
      }
    }
    quads.sort(function (a, b) { return b.d - a.d; });

    for (var k = 0; k < quads.length; k++) {
      var q = quads[k], col = colorAt(q.t);
      ctx.beginPath();
      ctx.moveTo(q.p[0].x, q.p[0].y);
      for (var m = 1; m < 4; m++) ctx.lineTo(q.p[m].x, q.p[m].y);
      ctx.closePath();
      if (this.mode === "wire") {
        ctx.strokeStyle = rgba(col, 0.55);
        ctx.lineWidth = 0.7;
        ctx.stroke();
      } else {
        ctx.fillStyle = rgba(col, 0.52);
        ctx.fill();
        ctx.strokeStyle = rgba(col, 0.32);
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }
    }

    // top highlight rim: re-stroke the front-facing boundary lightly
    ctx.strokeStyle = "rgba(94,242,255,.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var bi = 0; bi < nx; bi++) {
      var pp = proj[0][bi];
      if (bi === 0) ctx.moveTo(pp.x, pp.y); else ctx.lineTo(pp.x, pp.y);
    }
    ctx.stroke();

    // axes labels
    ctx.font = "9px 'IBM Plex Mono', monospace";
    ctx.fillStyle = "rgba(138,162,179,.85)";
    var la = this._project(1.08, -1.08, 0, scale, cx, cy);
    var lb = this._project(-1.08, 1.08, 0, scale, cx, cy);
    ctx.fillText(s.xLabel || "", la.x + 4, la.y + 10);
    ctx.fillText(s.yLabel || "", lb.x - 60, lb.y + 4);
    ctx.fillStyle = "rgba(94,242,255,.8)";
    var lz = this._project(-1.05, -1.05, 1.28, scale, cx, cy);
    ctx.fillText(s.zLabel || "", lz.x, lz.y - 4);

    // marker
    if (s.marker) {
      var mi = nearestIndex(s.x, s.marker.x), mj = nearestIndex(s.y, s.marker.y);
      if (mi >= 0 && mj >= 0) {
        var mz = (s.z[mj][mi] - zmin) / (zmax - zmin) * 1.15;
        var mu = nx > 1 ? mi / (nx - 1) * 2 - 1 : 0;
        var mv = ny > 1 ? mj / (ny - 1) * 2 - 1 : 0;
        var base = this._project(mu, mv, 0, scale, cx, cy);
        var top = this._project(mu, mv, mz, scale, cx, cy);
        ctx.save();
        ctx.strokeStyle = "rgba(255,177,92,.7)";
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.shadowColor = "rgba(255,177,92,.9)";
        ctx.shadowBlur = 16;
        ctx.fillStyle = "#ffd9a0";
        ctx.beginPath(); ctx.arc(top.x, top.y, 4.2, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(255,217,160,.55)";
        ctx.beginPath(); ctx.arc(top.x, top.y, 8.5, 0, Math.PI * 2); ctx.stroke();
        var val = s.z[mj][mi];
        ctx.fillStyle = "rgba(255,217,160,.95)";
        ctx.font = "10px 'IBM Plex Mono', monospace";
        ctx.fillText(fmt(val, s.dec) + " " + (s.unit || ""), top.x + 11, top.y - 7);
        ctx.restore();
      }
    }
  };

  function nearestIndex(arr, val) {
    if (!arr || !arr.length || typeof val !== "number" || !isFinite(val)) return -1;
    var best = 0, bd = Infinity;
    for (var i = 0; i < arr.length; i++) {
      var d = Math.abs(arr[i] - val);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function fmt(v, d) {
    if (!isFinite(v)) return "—";
    return v.toFixed(d == null ? 1 : d);
  }

  global.Scene3D = Scene3D;
})(window);
