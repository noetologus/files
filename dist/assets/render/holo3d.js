/* High-fidelity hologram renderer for U3VE.
   The surface is a real WebGL mesh with a Fresnel rim, additive blending,
   world-space scanlines and a slow sweep band. The shader technique follows
   the Three.js hologram shader published at
   https://threejsdemos.com/demos/shaders/hologram (Fresnel rim + scanlines +
   sweep band + additive blending). The unstable terms from that demo are
   intentionally omitted: they reduce legibility of a data surface. Three.js is
   vendored locally so the archive stays offline-first. */
(function (global) {
  "use strict";
  var THREE = global.THREE;
  var CYAN = 0x62f3ff;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function norm(v, range) { return (v - range[0]) / ((range[1] - range[0]) || 1); }

  function colorSpec(value, fallback) {
    var c = fallback == null ? CYAN : fallback;
    if (!value) return { color: new THREE.Color(c), opacity: 1 };
    var m = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?/.exec(String(value));
    if (m) return { color: new THREE.Color(+m[1] / 255, +m[2] / 255, +m[3] / 255), opacity: m[4] != null ? +m[4] : 1 };
    try { return { color: new THREE.Color(value), opacity: 1 }; } catch (e) { return { color: new THREE.Color(c), opacity: 1 }; }
  }

  var VERTEX = [
    "uniform float uTime;",
    "varying vec3 vNormal;",
    "varying vec3 vView;",
    "varying vec3 vWorld;",
    "void main () {",
    "  vec4 world = modelMatrix * vec4(position, 1.0);",
    "  vWorld = world.xyz;",
    "  vec4 mv = viewMatrix * world;",
    "  vNormal = normalize(normalMatrix * normal);",
    "  vView = -mv.xyz;",
    "  gl_Position = projectionMatrix * mv;",
    "}"
  ].join("\n");

  var FRAGMENT = [
    "uniform float uTime;",
    "uniform vec3 uColor;",
    "uniform float uScanDensity;",
    "uniform float uFresnelPower;",
    "uniform float uOpacity;",
    "uniform float uGridOpacity;",
    "varying vec3 vNormal;",
    "varying vec3 vView;",
    "varying vec3 vWorld;",
    "void main () {",
    "  vec3 n = normalize(vNormal);",
    "  if (!gl_FrontFacing) n = -n;",
    "  float fres = pow(1.0 - abs(dot(n, normalize(vView))), uFresnelPower);",
    "  float scan = mix(1.0, 0.72 + 0.28 * sin(vWorld.y * uScanDensity - uTime * 2.2), uGridOpacity);",
    "  float sweep = smoothstep(0.0, 0.055, 0.055 - abs(fract(vWorld.y * 0.34 - uTime * 0.16) - 0.5) + 0.028);",
    "  float edge = smoothstep(0.72, 1.0, abs(n.x));",
    "  float a = (fres * 0.85 + 0.62 + edge * 0.12) * scan + sweep * 0.34;",
    "  vec3 col = uColor * (0.88 + fres * 1.45 + sweep * 0.82 + edge * 0.16);",
    "  gl_FragColor = vec4(col, clamp(a, 0.0, 0.96) * uOpacity);",
    "}"
  ].join("\n");

  function Holo3D(canvas, opts) {
    this.canvas = canvas; this.opts = opts || {}; this.ok = false;
    if (!THREE || !canvas) return;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    } catch (e) { return; }
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    this.renderer.debug.checkShaderErrors = true;
    this.renderer.debug.onShaderError = function (gl, program, vs, fs) {
      var log = gl.getProgramInfoLog(program) || "shader compile error";
      console.error("HOLO SHADER", log);
    };
    if ("outputColorSpace" in this.renderer) this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    this.camera.position.set(0, 2.35, 4.6);
    this.camera.lookAt(0, -0.02, 0);
    this.holder = new THREE.Group();
    this.scene.add(this.holder);
    this.dynamic = new THREE.Group();
    this.base = new THREE.Group();
    this.holder.add(this.base, this.dynamic);
    this.yaw = this.opts.yaw != null ? this.opts.yaw : -0.56;
    this.pitch = this.opts.pitch != null ? this.opts.pitch : -0.12;
    this.zoom = 1;
    this.auto = this.opts.auto !== false;
    this.mode = "solid";
    this.style = { gridDensity: 72, gridOpacity: 0.22, surfaceOpacity: 0.82 };
    this.uniforms = {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(CYAN) },
      uScanDensity: { value: this.style.gridDensity },
      uFresnelPower: { value: 2.15 },
      uOpacity: { value: this.style.surfaceOpacity },
      uGridOpacity: { value: this.style.gridOpacity }
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      side: THREE.DoubleSide, toneMapped: false
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.dynamic.add(this.mesh);
    // A low-opacity additive body keeps the surface readable on top of the
    // Fresnel shell. The shader still supplies the rim, scanlines and sweep.
    this.fillMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.055, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    this.fillMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.fillMaterial);
    this.dynamic.add(this.fillMesh);
    this.wireMaterial = new THREE.LineBasicMaterial({
      color: CYAN, transparent: true, opacity: 0.035, blending: THREE.AdditiveBlending, depthWrite: false
    });
    this.wire = new THREE.LineSegments(new THREE.BufferGeometry(), this.wireMaterial);
    this.dynamic.add(this.wire);
    this.lineGroup = new THREE.Group();
    this.pointGroup = new THREE.Group();
    this.dynamic.add(this.lineGroup, this.pointGroup);
    this._buildBase();
    this._bind();
    this.ok = true;
    this.resize();
    this.start();
  }

  Holo3D.prototype._buildBase = function () {
    var self = this;
    var grid = new THREE.GridHelper(4.8, 24, 0x0e7490, 0x0b2530);
    grid.position.y = -0.62;
    if (grid.material) {
      grid.material.transparent = true; grid.material.opacity = 0.055;
      grid.material.depthWrite = false; grid.material.blending = THREE.AdditiveBlending;
    }
    this.base.add(grid);
    this.baseGrid = grid;
    var ringMat = new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    var ring = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.011, 8, 160), ringMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = -0.61; this.base.add(ring);
    var inner = new THREE.Mesh(new THREE.TorusGeometry(1.34, 0.007, 8, 128), ringMat.clone());
    inner.material.opacity = 0.24; inner.rotation.x = Math.PI / 2; inner.position.y = -0.61; this.base.add(inner);
    var cone = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 1.22, 1.22, 64, 1, true), new THREE.MeshBasicMaterial({
      color: 0x2bd6ff, transparent: true, opacity: 0.022, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    cone.position.y = -0.03; this.base.add(cone);
    // deterministic sparse dust: depth without random projector noise.
    var pts = [], seed = 17;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var i = 0; i < 90; i++) {
      var a = rnd() * Math.PI * 2, r = 1.4 + rnd() * 1.5, y = -0.5 + rnd() * 2.1;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    var dustGeo = new THREE.BufferGeometry().setFromPoints(pts);
    var dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      color: 0x8cefff, size: 0.018, transparent: true, opacity: 0.32,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    }));
    this.base.add(dust);
    this._baseRing = ring;
  };

  Holo3D.prototype._bind = function () {
    var self = this, drag = false, lx = 0, ly = 0;
    this.canvas.addEventListener("pointerdown", function (e) {
      drag = true; lx = e.clientX; ly = e.clientY;
      try { self.canvas.setPointerCapture(e.pointerId); } catch (err) {}
    });
    this.canvas.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
      self.yaw += dx * 0.007;
      self.pitch = clamp(self.pitch + dy * 0.005, -0.42, 0.34);
    });
    this.canvas.addEventListener("pointerup", function () { drag = false; });
    this.canvas.addEventListener("pointercancel", function () { drag = false; });
    this.canvas.addEventListener("wheel", function (e) {
      e.preventDefault(); self.zoom = clamp(self.zoom * (e.deltaY > 0 ? 0.93 : 1.07), 0.55, 2.2);
    }, { passive: false });
    global.addEventListener("resize", function () { self.resize(); });
  };

  Holo3D.prototype.resize = function () {
    if (!this.ok) return;
    var r = this.canvas.getBoundingClientRect();
    var w = Math.max(2, r.width || this.canvas.clientWidth || 2);
    var h = Math.max(2, r.height || this.canvas.clientHeight || 2);
    this.w = w; this.h = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  Holo3D.prototype._toV3 = function (p) {
    var b = this._b;
    return new THREE.Vector3(
      (norm(p[0], b.x) * 2 - 1) * 1.65,
      (norm(p[2], b.z) - 0.46) * 1.28,
      (norm(p[1], b.y) * 2 - 1) * 1.12
    );
  };

  Holo3D.prototype._clear = function (group) {
    while (group.children.length) {
      var c = group.children[group.children.length - 1];
      group.remove(c);
      if (c.geometry) c.geometry.dispose();
      if (c.material) { if (Array.isArray(c.material)) c.material.forEach(function (m) { m.dispose(); }); else c.material.dispose(); }
    }
  };

  Holo3D.prototype.setScene = function (s) {
    if (!this.ok) return;
    this.sceneData = s;
    var mesh = s && s.meshes && s.meshes[0];
    if (!mesh || !mesh.vertices || !mesh.faces || !mesh.faces.length) {
      this.mesh.visible = false; this.fillMesh.visible = false; this.wire.visible = false;
      this._clear(this.lineGroup); this._clear(this.pointGroup); return;
    }
    this._b = s.bounds || { x: [-1, 1], y: [-1, 1], z: [0, 1] };
    var self = this, verts = mesh.vertices, faces = mesh.faces;
    var pos = new Float32Array(verts.length * 3);
    var col = new Float32Array(verts.length * 3);
    var cLow = new THREE.Color(0x06465c), cMid = new THREE.Color(0x2ad8f2), cHigh = new THREE.Color(0xb8fbff);
    for (var i = 0; i < verts.length; i++) {
      var p = this._toV3(verts[i]); pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      var ht = clamp(norm(verts[i][2], this._b.z), 0, 1), cc = new THREE.Color();
      if (ht < 0.55) cc.copy(cLow).lerp(cMid, ht / 0.55); else cc.copy(cMid).lerp(cHigh, (ht - 0.55) / 0.45);
      col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
    }
    var idx = [];
    faces.forEach(function (f) {
      if (f.length === 4) { idx.push(f[0], f[1], f[2], f[0], f[2], f[3]); }
      else if (f.length === 3) { idx.push(f[0], f[1], f[2]); }
    });
    var geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geom.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geom.setIndex(idx);
    geom.computeVertexNormals();
    geom.computeBoundingSphere();
    this.mesh.geometry.dispose();
    this.mesh.geometry = geom;
    this.mesh.visible = this.mode !== "wire";
    this.fillMesh.geometry = geom;
    this.fillMesh.visible = this.mode !== "wire";
    var wg = new THREE.WireframeGeometry(geom);
    this.wire.geometry.dispose();
    this.wire.geometry = wg;
    this.wire.visible = this.mode === "wire";
    this.wireMaterial.opacity = this.mode === "wire" ? 0.62 : 0.0;

    this._clear(this.lineGroup);
    this._clear(this.pointGroup);
    // Sparse parametric contours read as scanline bands and keep the shader
    // rim visible instead of drowning it in a dense triangle wireframe.
    if (s.grid && s.grid.nx && s.grid.ny) {
      var nx = s.grid.nx, ny = s.grid.ny;
      var rowPts = [], colPts = [];
      for (var j = 0; j < ny; j++) {
        var row = [];
        for (var ii = 0; ii < nx; ii++) row.push(self._toV3(verts[j * nx + ii]));
        rowPts.push(new THREE.Line(new THREE.BufferGeometry().setFromPoints(row), new THREE.LineBasicMaterial({
          color: 0x9af6ff, transparent: true, opacity: 0.009, blending: THREE.AdditiveBlending, depthWrite: false
        })));
      }
      for (var k = 0; k < nx; k++) {
        var colv = [];
        for (var jj = 0; jj < ny; jj++) colv.push(self._toV3(verts[jj * nx + k]));
        colPts.push(new THREE.Line(new THREE.BufferGeometry().setFromPoints(colv), new THREE.LineBasicMaterial({
          color: 0x62f3ff, transparent: true, opacity: 0.003, blending: THREE.AdditiveBlending, depthWrite: false
        })));
      }
      // bright perimeter rim: the hologram silhouette
      [0, ny - 1].forEach(function (jj) {
        var edge = [];
        for (var ei = 0; ei < nx; ei++) edge.push(self._toV3(verts[jj * nx + ei]));
        rowPts.push(new THREE.Line(new THREE.BufferGeometry().setFromPoints(edge), new THREE.LineBasicMaterial({
          color: 0xd6ffff, transparent: true, opacity: 0.50, blending: THREE.AdditiveBlending, depthWrite: false
        })));
      });
      [0, nx - 1].forEach(function (ii) {
        var edge = [];
        for (var ej = 0; ej < ny; ej++) edge.push(self._toV3(verts[ej * nx + ii]));
        rowPts.push(new THREE.Line(new THREE.BufferGeometry().setFromPoints(edge), new THREE.LineBasicMaterial({
          color: 0xb8fbff, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false
        })));
      });
      rowPts.forEach(function (ln) { self.lineGroup.add(ln); });
      colPts.forEach(function (ln) { self.lineGroup.add(ln); });
    }
    (s.lines || []).forEach(function (l) {
      if (!l.points || l.points.length < 2) return;
      // Skip the runtime's dense parameter-grid rows/columns: the shader
      // scanlines and the perimeter rim already carry the hologram structure.
      if (!l.glow && !l.dash && l.width && l.width < 1) return;
      var pts = l.points.map(function (p) { return self._toV3(p); });
      var g = new THREE.BufferGeometry().setFromPoints(pts);
      var cs = colorSpec(l.color, CYAN);
      var mat;
      if (l.dash) {
        mat = new THREE.LineDashedMaterial({ color: cs.color, transparent: true, opacity: Math.min(1, cs.opacity * 1.5), dashSize: 0.075, gapSize: 0.055, blending: THREE.AdditiveBlending, depthWrite: false });
      } else {
        mat = new THREE.LineBasicMaterial({ color: cs.color, transparent: true, opacity: Math.min(1, cs.opacity * (l.glow ? 2.2 : 1.2)), blending: THREE.AdditiveBlending, depthWrite: false });
      }
      var line = new THREE.Line(g, mat);
      if (l.dash) line.computeLineDistances();
      self.lineGroup.add(line);
    });
    (s.points || []).forEach(function (group) {
      if (!group.points || !group.points.length) return;
      var pts = group.points.map(function (p) { return self._toV3(p); });
      var g = new THREE.BufferGeometry().setFromPoints(pts);
      var cs = colorSpec(group.color, 0xffd9a0);
      var mat = new THREE.PointsMaterial({
        color: cs.color, size: 0.07 * ((group.size || 5) / 5), transparent: true,
        opacity: 0.98, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
      });
      self.pointGroup.add(new THREE.Points(g, mat));
      var last = pts[pts.length - 1];
      var halo = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 12), new THREE.MeshBasicMaterial({
        color: cs.color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      halo.position.copy(last); self.pointGroup.add(halo);
    });
  };

  Holo3D.prototype.setStyle = function (style) {
    style = style || {};
    if (style.gridDensity != null) this.style.gridDensity = clamp(style.gridDensity, 4, 120);
    if (style.gridOpacity != null) this.style.gridOpacity = clamp(style.gridOpacity, 0, 1);
    if (style.surfaceOpacity != null) this.style.surfaceOpacity = clamp(style.surfaceOpacity, 0.1, 1);
    if (!this.ok) return;
    this.uniforms.uScanDensity.value = this.style.gridDensity;
    this.uniforms.uGridOpacity.value = this.style.gridOpacity;
    this.uniforms.uOpacity.value = this.style.surfaceOpacity;
    this.fillMaterial.opacity = 0.02 + this.style.surfaceOpacity * 0.055;
    if (this.baseGrid && this.baseGrid.material) this.baseGrid.material.opacity = 0.02 + this.style.gridOpacity * 0.06;
  };

  Holo3D.prototype.setMode = function (m) {
    this.mode = m || "solid";
    if (!this.ok) return;
    this.mesh.visible = this.mode !== "wire";
    this.fillMesh.visible = this.mode !== "wire";
    this.wire.visible = this.mode === "wire";
    this.wireMaterial.opacity = this.mode === "wire" ? 0.62 : 0.0;
  };
  Holo3D.prototype.setAuto = function (v) { this.auto = !!v; };
  Holo3D.prototype.reset = function () { this.yaw = -0.56; this.pitch = -0.07; this.zoom = 1; };
  Holo3D.prototype.start = function () {
    if (!this.ok || this.running) return;
    this.running = true;
    var self = this;
    function loop(now) {
      if (!self.running) return;
      try {
        var t = now * 0.001;
        self.uniforms.uTime.value = t;
        if (self.auto) self.yaw += 0.0022;
        self.holder.rotation.y = self.yaw;
        self.holder.rotation.x = self.pitch;
        self.camera.position.z = 4.9 / self.zoom;
        self.camera.lookAt(0, 0.03, 0);
        self.renderer.render(self.scene, self.camera);
      } catch (err) {
        if (global.console) global.console.error("HOLO LOOP", err);
      }
      self.raf = global.requestAnimationFrame(loop);
    }
    this.raf = global.requestAnimationFrame(loop);
  };
  Holo3D.prototype.stop = function () {
    this.running = false;
    if (this.raf) global.cancelAnimationFrame(this.raf);
  };

  global.Holo3D = Holo3D;
})(window);
