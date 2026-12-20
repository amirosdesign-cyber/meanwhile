/* ------------------------------------------------------------------
   GLOBE RENDERER — builds the dotted-continent geometry and draws
   backdrop → far dots → glass → near dots.
------------------------------------------------------------------- */
window.MW = window.MW || {};

(function (MW) {
  // Deterministic per-dot random
  const rnd = i => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  class GlobeRenderer {
    constructor(cfg, bgCfg) {
      this.cfg = cfg; this.bgCfg = bgCfg;
      const S = MW.Shaders;
      this.bgShader = createShader(S.bgVert, S.bgFrag);
      this.glassShader = createShader(S.glassVert, S.glassFrag);
      this.dotShader = createShader(S.dotVert, S.dotFrag);
      this.dots = this.buildDots(window.MEANWHILE_LAND);
      const n = window.MEANWHILE_LAND_LATTICE || 42000;
      this.spacing = Math.sqrt(4 * Math.PI / n);
    }

    // Each dot = 4 vertices sharing one centre; the vertex shader expands them into a camera-facing quad.
    // Night-side city lights (a stylized approximation, see data/city-lights.js): every land dot gets a 0..1 weight from
    // the metropolitan areas around it — a bright core and a wider, fainter halo per city, scaled by population.
    cityLightWeights(land) {
      const n = land.length / 2, w = new Float32Array(n), C = window.MEANWHILE_CITIES || [], D = Math.PI / 180;
      const cs = C.map(([lon, lat, pop]) => {
        const v = MW.Time.lonLatToVec(lon, lat), sg = (0.55 + 0.26 * Math.sqrt(pop)) * D;
        return { v, s2: sg * sg, A: Math.min(1, 0.24 + 0.40 * Math.log10(1 + pop)), cut: 1 - 8 * sg * sg };
      });
      for (let i = 0; i < n; i++) {
        const [x, y, z] = MW.Time.lonLatToVec(land[i * 2], land[i * 2 + 1]);
        let rest = 1;
        for (const c of cs) {
          const dot = x * c.v[0] + y * c.v[1] + z * c.v[2];
          if (dot < c.cut) continue;
          const d2 = 2 - 2 * dot;
          rest *= 1 - c.A * (Math.exp(-d2 / c.s2) + 0.22 * Math.exp(-d2 / (c.s2 * 6.5)));
        }
        const I = 1 - rest, t = Math.min(1, Math.max(0, (I - 0.10) / 0.62));
        w[i] = t * t * (3 - 2 * t);
      }
      return w;
    }

    buildDots(land) {
      const n = land.length / 2, lights = this.cityLightWeights(land);
      const g = new p5.Geometry(1, 1);
      g.gid = 'meanwhile-land-dots';
      const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
      for (let i = 0; i < n; i++) {
        const [x, y, z] = MW.Time.lonLatToVec(land[i * 2], land[i * 2 + 1]);
        const r = rnd(i);
        for (const c of corners) {
          g.vertices.push(new p5.Vector(x, y, z));
          g.vertexNormals.push(new p5.Vector(r, lights[i] * (0.72 + 0.28 * rnd(i + 7.3)), 0));
          g.uvs.push(c[0], c[1]);
        }
        const b = i * 4;
        g.faces.push([b, b + 1, b + 2], [b, b + 2, b + 3]);
      }
      return g;
    }

    drawBackdrop(f) {
      const sh = this.bgShader, p = f.pal, bg = this.bgCfg;
      shader(sh);
      sh.setUniform('uRes', [f.pxW, f.pxH]);
      sh.setUniform('uTime', f.t);
      sh.setUniform('uGlobeC', [f.cx * f.pd, (f.h - f.cy) * f.pd]);
      sh.setUniform('uGlobeR', f.globePx * f.pd);
      sh.setUniform('uSunView', [f.sunView[0], -f.sunView[1], f.sunView[2]]);
      sh.setUniform('uA', p.A); sh.setUniform('uB', p.B); sh.setUniform('uC', p.C);
      sh.setUniform('uDeep', p.deep); sh.setUniform('uLight', p.light); sh.setUniform('uWarm', p.warm);
      sh.setUniform('uHalo', p.halo * bg.halo); sh.setUniform('uFloor', bg.floor);
      sh.setUniform('uGrain', bg.grain); sh.setUniform('uNight', p.night);
      sh.setUniform('uDrift', bg.drift); sh.setUniform('uFloat', f.bob);
      noStroke();
      rect(0, 0, 1, 1);
    }

    drawGlobe(f) {
      const c = this.cfg, p = f.pal;
      push();
      translate(0, f.bobWorld, 0);
      rotateX(-f.tilt);
      rotateY(f.yaw);

      const dotUniforms = pass => {
        const d = this.dotShader;
        shader(d);
        d.setUniform('uSunDir', f.sunDir);
        d.setUniform('uDotR', this.spacing * 0.5 * c.dotSize);
        d.setUniform('uPass', pass);
        d.setUniform('uLight', p.light); d.setUniform('uDeep', p.deep); d.setUniform('uC', p.C);
        d.setUniform('uNightAlpha', c.nightDotAlpha); d.setUniform('uBackAlpha', c.backDotAlpha);
        d.setUniform('uCityLights', c.cityLights);
        d.setUniform('uTerm', c.terminator);
      };

      // 1 — far hemisphere, seen faintly through the glass
      dotUniforms(0);
      model(this.dots);

      // 2 — the glass body
      const g = this.glassShader;
      shader(g);
      g.setUniform('uSunDir', f.sunDir); g.setUniform('uSunView', f.sunView);
      g.setUniform('uA', p.A); g.setUniform('uB', p.B); g.setUniform('uC', p.C);
      g.setUniform('uDeep', p.deep); g.setUniform('uLight', p.light); g.setUniform('uWarm', p.warm);
      g.setUniform('uTerm', c.terminator); g.setUniform('uNight', p.night);
      sphere(0.995, 96, 72);

      // 3 — near hemisphere dots
      dotUniforms(1);
      model(this.dots);
      pop();
    }
  }

  MW.GlobeRenderer = GlobeRenderer;
})(window.MW);
