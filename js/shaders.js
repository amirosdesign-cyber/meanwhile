/* ------------------------------------------------------------------
   SHADERS (GLSL ES 1.00, premultiplied-alpha output — matches p5's BLEND mode)
------------------------------------------------------------------- */
window.MW = window.MW || {};

MW.Shaders = {

/* ===== Backdrop: soft mesh-gradient, halo, floor light, grain ===== */
bgVert: `
precision highp float;
attribute vec3 aPosition;
void main() { gl_Position = vec4(aPosition.xy * 2.0 - 1.0, 0.0, 1.0); }
`,
bgFrag: `
precision highp float;
uniform vec2  uRes;        // device px
uniform float uTime;
uniform vec2  uGlobeC;     // device px, GL coords (y up)
uniform float uGlobeR;     // device px
uniform vec3  uSunView;    // x right, y UP, z toward viewer
uniform vec3  uA, uB, uC, uDeep, uLight;
uniform vec3 uWarm;
uniform float uHalo, uFloor, uGrain, uNight, uDrift, uFloat;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }

void main() {
  float S = min(uRes.x, uRes.y);
  vec2 p  = (gl_FragCoord.xy - 0.5 * uRes) / S;
  vec2 gc = (uGlobeC - 0.5 * uRes) / S;
  float R = uGlobeR / S;
  float t = uTime * 0.045 * uDrift;

  // Sun direction on screen; when the sun faces the viewer the gradient becomes concentric.
  vec2 s2 = uSunView.xy;
  float sl = length(s2);
  vec2 sdir = sl > 0.001 ? s2 / sl : vec2(0.9, 0.25);
  float side = smoothstep(0.0, 0.85, sl);
  float reach = 0.30 + 0.70 * side;

  // Slow organic warp
  vec2 w = vec2(fbm(p * 1.35 + vec2(0.0, t)), fbm(p * 1.35 + vec2(5.2, 1.3 - t))) - 0.5;
  vec2 q = p + w * 0.42;

  vec3 col = uB;
  // cool body, opposite the sun
  float dA = length(q - (gc - sdir * 0.60 * reach)) / 0.78;
  col = mix(col, uA, exp(-dA * dA) * 0.96);
  // far cool corner keeps the field from going flat
  float dA2 = length(q - (gc + vec2(-0.55, 0.28) * 1.2)) / 0.65;
  col = mix(col, uA, exp(-dA2 * dA2) * 0.35);
  // warm body, sun side
  float dC = length(q - (gc + sdir * 0.58 * reach)) / 0.70;
  col = mix(col, uC, exp(-dC * dC) * 0.94);
  // a faint second warm bloom low in the frame
  float dC2 = length(q - (gc + vec2(0.18 * sdir.x, -0.46))) / 0.55;
  col = mix(col, uWarm, exp(-dC2 * dC2) * 0.30);
  // edges settle toward the deep tone
  float edge = smoothstep(0.38, 1.05, length(p * vec2(0.8, 1.15)));
  col = mix(col, uDeep, edge * (0.10 + 0.22 * uNight));

  // atmospheric halo, weighted toward the sunlit limb
  vec2 d = p - gc;
  float dist = length(d);
  float outside = max(dist - R, 0.0);
  float hl = exp(-outside / (R * 0.20)) * smoothstep(R * 0.92, R * 1.02, dist);
  float facingSun = 0.30 + 0.70 * smoothstep(-0.5, 1.0, dot(d / max(dist, 1e-4), sdir) * side + (1.0 - side) * 0.35);
  col = mix(col, uLight, hl * uHalo * facingSun * 0.40);
  // soft directional wash: the sun is somewhere off-frame on this side, so the field warms gently toward it
  float along = dot(p - gc, sdir);
  float wash = smoothstep(-0.05, 0.95, along) * (0.45 + 0.55 * side);
  col = mix(col, mix(uWarm, uLight, 0.25), wash * 0.13 * uHalo * (1.0 - 0.45 * uNight));
  float hw = exp(-outside / (R * 0.75));
  col = mix(col, uWarm, hw * uHalo * facingSun * 0.20);

  // luminous pool of light under the floating globe
  vec2 fc = gc + vec2(0.0, -R * 1.20) + vec2(0.0, -uFloat * R * 0.6);
  vec2 fe = (p - fc) / vec2(R * 0.95, R * 0.11);
  float fl = exp(-dot(fe, fe) * 1.3);
  vec2 fe2 = (p - fc) / vec2(R * 1.55, R * 0.30);
  float fl2 = exp(-dot(fe2, fe2) * 1.6);
  col = mix(col, uLight, fl * uFloor * 0.85);
  col = mix(col, uLight, fl2 * uFloor * 0.16);

  // grain / dither
  float g = hash(gl_FragCoord.xy + fract(uTime * 0.37) * 91.7) - 0.5;
  col += g * uGrain;
  gl_FragColor = vec4(col, 1.0);
}
`,

/* ===== Glass body of the globe ===== */
glassVert: `
precision highp float;
attribute vec3 aPosition;
uniform mat4 uModelViewMatrix;
uniform mat4 uProjectionMatrix;
varying vec3 vN; varying vec3 vP; varying vec3 vM;
void main() {
  vec4 vp = uModelViewMatrix * vec4(aPosition, 1.0);
  vP = vp.xyz;
  vM = normalize(aPosition);
  vN = normalize(mat3(uModelViewMatrix) * vM);
  gl_Position = uProjectionMatrix * vp;
}
`,
glassFrag: `
precision highp float;
varying vec3 vN; varying vec3 vP; varying vec3 vM;
uniform vec3 uSunDir;   // Earth-fixed
uniform vec3 uSunView;  // view space (p5 axes, y down)
uniform vec3 uA, uB, uC, uDeep, uLight, uWarm;
uniform vec2 uTerm;
uniform float uNight;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(-vP);
  float f = dot(N, V);
  if (f < 0.0) discard;
  float fres = pow(1.0 - f, 2.2);
  float sun = dot(normalize(vM), uSunDir);
  float lit = smoothstep(uTerm.x, uTerm.y, sun);

  // body: translucent tint, cool away from the sun, warm toward it — kept mid-tone so light points stay crisp
  vec3 cool = mix(uA, uDeep, 0.30);
  vec3 body = mix(cool, uWarm, smoothstep(-0.55, 0.95, sun));
  body = mix(uDeep, body, mix(0.22, 1.0, lit));
  body = mix(body, uDeep, 0.52 * (0.35 + 0.65 * lit));
  body *= 1.0 - 0.50 * uNight * (1.0 - lit);                              // the shadowed side of the glass sinks toward near-black indigo
  float tw = exp(-pow((sun - 0.02) / 0.17, 2.0));
  body = mix(body, uWarm, tw * 0.45);
  float alpha = 0.34 + 0.34 * fres + 0.05 * lit + 0.10 * uNight * (1.0 - lit);

  // light that lives *inside* the glass (added on top, not blended)
  vec3 sv = normalize(uSunView);
  float core = pow(f, 1.5);
  vec3 glow = uWarm * (0.05 + 0.09 * lit) * core;                         // inner warmth
  float towardSun = smoothstep(-0.35, 0.90, dot(N, sv));                  // rim and scattering belong to the sun-facing edge
  glow += uLight * pow(1.0 - f, 1.6) * (0.04 + 0.30 * towardSun * (0.45 + 0.55 * lit)) * 0.85;   // luminous rim, strongest toward the sun
  glow += uWarm * pow(1.0 - f, 3.2) * towardSun * 0.22;                    // thin warm edge on the sun-facing limb
  glow += mix(uWarm, uLight, 0.35) * pow(max(dot(N, sv), 0.0), 2.2) * core * 0.07 * lit;   // warm light scattering through the glass
  vec3 H = normalize(sv + vec3(0.0, 0.0, 1.0));
  glow += uLight * pow(max(dot(N, H), 0.0), 9.0) * 0.10 * lit;             // broad sheen toward the sun
  float bounce = pow(1.0 - f, 2.6) * max(-dot(N, sv), 0.0);                // refracted light on the far limb
  glow += mix(uC, uLight, 0.4) * bounce * 0.30;
  float topLight = smoothstep(0.1, 1.0, -N.y) * pow(1.0 - f, 1.3);          // soft cap of light at the top
  glow += uLight * topLight * 0.18;

  vec3 col = min(body * alpha + glow, vec3(1.0));
  gl_FragColor = vec4(col, clamp(alpha + 0.06, 0.0, 0.92));
}
`,

/* ===== Land dots: camera-facing billboards on the sphere ===== */
dotVert: `
precision highp float;
attribute vec3 aPosition;   // dot centre on the unit sphere (Earth-fixed)
attribute vec3 aNormal;     // x: per-dot random
attribute vec2 aTexCoord;   // quad corner 0..1
uniform mat4 uModelViewMatrix;
uniform mat4 uProjectionMatrix;
uniform vec3  uSunDir;
uniform float uDotR;        // dot radius, world units
uniform float uPass;        // 0 = far hemisphere (through the glass), 1 = near hemisphere
uniform float uCityLights;
varying vec2  vCorner;
varying float vLight;
varying float vSun;
varying float vFacing;
varying float vRand;
void main() {
  vec3 n = normalize(aPosition);
  vec4 vc = uModelViewMatrix * vec4(n, 1.0);
  vec3 vn = normalize(mat3(uModelViewMatrix) * n);
  float facing = dot(vn, normalize(-vc.xyz));
  vec2 c = aTexCoord * 2.0 - 1.0;
  float shrink = mix(0.42, 1.0, smoothstep(0.0, 0.65, abs(facing)));
  float dark = 1.0 - smoothstep(-0.16, 0.10, dot(n, uSunDir));
  float city = aNormal.y * dark * uCityLights;                 // 0..1: how much this dot glows as a city light right now
  vc.xy += c * uDotR * 1.6 * shrink * (1.0 + 0.55 * city);
  vLight = city;
  gl_Position = uProjectionMatrix * vc;
  bool keep = (uPass > 0.5) ? (facing > 0.0) : (facing <= 0.0);
  if (!keep) gl_Position = vec4(3.0, 3.0, 3.0, 1.0);
  vCorner = c; vSun = dot(n, uSunDir); vFacing = facing; vRand = aNormal.x;
}
`,
dotFrag: `
precision highp float;
varying vec2  vCorner;
varying float vLight;
varying float vSun;
varying float vFacing;
varying float vRand;
uniform vec3  uLight, uDeep, uC;
uniform float uPass, uNightAlpha, uBackAlpha;
uniform vec2  uTerm;
void main() {
  float d = length(vCorner) * 1.6;                 // 1.0 = nominal dot edge
  float a = 1.0 - smoothstep(0.30, 1.0, d);        // soft-edged point of light: bright core, no rim, no outline
  a = a * a * (3.0 - 2.0 * a);
  if (a < 0.004) discard;
  float lit = smoothstep(uTerm.x, uTerm.y, vSun);
  float tw = exp(-pow((vSun - 0.03) / 0.15, 2.0));
  vec3 nightC = mix(uDeep, uLight, 0.66);
  vec3 col = mix(nightC, uLight, lit);
  col = mix(col, mix(uC, uLight, 0.6), tw * 0.35);
  col *= 0.97 + 0.06 * vRand;
  float alpha;
  if (uPass > 0.5) alpha = mix(uNightAlpha, 1.0, lit) * smoothstep(0.0, 0.30, vFacing);   // emissive floor
  else             alpha = uBackAlpha * mix(0.65, 1.0, lit) * smoothstep(0.0, 0.25, -vFacing);
  // city lights: warm ivory to soft gold, strongest at the core of a populated area
  vec3 glowC = mix(vec3(1.0, 0.78, 0.42), vec3(1.0, 0.93, 0.76), 0.25 + 0.75 * vRand);
  float cl = vLight * (uPass > 0.5 ? 1.0 : 0.3);
  col = mix(col, glowC, clamp(cl * 1.25, 0.0, 1.0));
  alpha = mix(alpha, max(alpha, 0.98 * (uPass > 0.5 ? 1.0 : 0.25)), cl);
  float ad = a * alpha;
  gl_FragColor = vec4(col * ad, ad * mix(0.78, 0.50, cl));   // premultiplied with a little additive lift: reads as light
}
`,
};
