import{n as e}from"./rolldown-runtime-XKyaHtl9.js";import{u as t,v as n}from"./media-CXB4109Y.js";import{t as r}from"./layers-B7CPtGZp.js";var i=`// License: MIT
// Author: rectalogic
// Description: A crossfade through a strong zoom blur
// Tags: zoom, blur, blend
// Preview: 0.5
// ported by gre from https://gist.github.com/rectalogic/b86b90161503a0023231

// Converted from https://github.com/rectalogic/rendermix-basic-effects/blob/master/assets/com/rendermix/CrossZoom/CrossZoom.frag
// Which is based on https://github.com/evanw/glfx.js/blob/master/src/filters/blur/zoomblur.js
// With additional easing functions from https://github.com/rectalogic/rendermix-basic-effects/blob/master/assets/com/rendermix/Easing/Easing.glsllib

// @range(0, 1) Blur strength
uniform float strength; // = 0.4

const float PI = 3.141592653589793;

float Linear_ease(in float begin, in float change, in float duration, in float time) {
    return change * time / duration + begin;
}

float Exponential_easeInOut(in float begin, in float change, in float duration, in float time) {
    if (time == 0.0)
        return begin;
    else if (time == duration)
        return begin + change;
    time = time / (duration / 2.0);
    if (time < 1.0)
        return change / 2.0 * pow(2.0, 10.0 * (time - 1.0)) + begin;
    return change / 2.0 * (-pow(2.0, -10.0 * (time - 1.0)) + 2.0) + begin;
}

float Sinusoidal_easeInOut(in float begin, in float change, in float duration, in float time) {
    return -change / 2.0 * (cos(PI * time / duration) - 1.0) + begin;
}

float rand (vec2 co) {
  return fract(sin(dot(co.xy ,vec2(12.9898,78.233))) * 43758.5453);
}

vec4 crossFade(in vec2 uv, in float dissolve) {
    return mix(getFromColor(uv), getToColor(uv), dissolve);
}

vec4 transition(vec2 uv) {
    vec2 texCoord = uv.xy / vec2(1.0).xy;

    vec2 center = vec2(Linear_ease(0.25, 0.5, 1.0, progress), 0.5);
    float dissolve = Exponential_easeInOut(0.0, 1.0, 1.0, progress);

    // Mirrored sinusoidal loop. 0->strength then strength->0
    float strength = Sinusoidal_easeInOut(0.0, strength, 0.5, progress);

    vec4 color = vec4(0.0);
    float total = 0.0;
    vec2 toCenter = center - texCoord;

    /* randomize the lookup values to hide the fixed number of samples */
    float offset = rand(uv);

    for (float t = 0.0; t <= 40.0; t++) {
        float percent = (t + offset) / 40.0;
        float weight = 4.0 * (percent - percent * percent);
        color += crossFade(texCoord + toCenter * percent * strength, dissolve) * weight;
        total += weight;
    }
    return color / total;
}
`,a=`// Author: pschroen
// License: MIT
// Description: A diagonal wipe with a warped, smeared edge
// Tags: wipe, warp, directional

// @param Softness of the edge
uniform float smoothness; // = 0.1
// @param Direction of the wipe
uniform vec2 direction; // = vec2(-1.0, 1.0)

const vec2 center = vec2(0.5, 0.5);

vec4 transition (vec2 uv) {
  vec2 v = normalize(direction);
  v /= abs(v.x) + abs(v.y);
  float d = v.x * center.x + v.y * center.y;
  float m = 1.0 - smoothstep(-smoothness, 0.0, v.x * uv.x + v.y * uv.y - (d - 0.5 + progress * (1.0 + smoothness)));
  return mix(getFromColor((uv - 0.5) * (1.0 - m) + 0.5), getToColor((uv - 0.5) * m + 0.5), m);
}
`,o=`// Author: Sergey Kosarevsky
// License: MIT
// Description: A crossfade through an out-of-focus blur
// Tags: blur, blend
// Ported from https://gist.github.com/corporateshark/b9f8e5675c647e615419

// @param Amount of blur
uniform float blurSize; // = 0.02

// 12-tap Poisson disk
// https://github.com/spite/Wagner/blob/master/fragment-shaders/poisson-disc-blur-fs.glsl

vec4 transition(vec2 uv) {
  float T = progress;
  float half_ = 0.5;
  float D = (T < half_) ? mix(0.0, blurSize, T / half_) : mix(blurSize, 0.0, (T - half_) / half_);
  vec4 C0 = getFromColor(uv);
  vec4 C1 = getToColor(uv);
  C0 += getFromColor(vec2(-0.326, -0.406) * D + uv);
  C1 += getToColor(vec2(-0.326, -0.406) * D + uv);
  C0 += getFromColor(vec2(-0.840, -0.074) * D + uv);
  C1 += getToColor(vec2(-0.840, -0.074) * D + uv);
  C0 += getFromColor(vec2(-0.696,  0.457) * D + uv);
  C1 += getToColor(vec2(-0.696,  0.457) * D + uv);
  C0 += getFromColor(vec2(-0.203,  0.621) * D + uv);
  C1 += getToColor(vec2(-0.203,  0.621) * D + uv);
  C0 += getFromColor(vec2( 0.962, -0.195) * D + uv);
  C1 += getToColor(vec2( 0.962, -0.195) * D + uv);
  C0 += getFromColor(vec2( 0.473, -0.480) * D + uv);
  C1 += getToColor(vec2( 0.473, -0.480) * D + uv);
  C0 += getFromColor(vec2( 0.519,  0.767) * D + uv);
  C1 += getToColor(vec2( 0.519,  0.767) * D + uv);
  C0 += getFromColor(vec2( 0.185, -0.893) * D + uv);
  C1 += getToColor(vec2( 0.185, -0.893) * D + uv);
  C0 += getFromColor(vec2( 0.507,  0.064) * D + uv);
  C1 += getToColor(vec2( 0.507,  0.064) * D + uv);
  C0 += getFromColor(vec2( 0.896,  0.412) * D + uv);
  C1 += getToColor(vec2( 0.896,  0.412) * D + uv);
  C0 += getFromColor(vec2(-0.322, -0.933) * D + uv);
  C1 += getToColor(vec2(-0.322, -0.933) * D + uv);
  C0 += getFromColor(vec2(-0.792, -0.598) * D + uv);
  C1 += getToColor(vec2(-0.792, -0.598) * D + uv);
  C0 /= 13.0;
  C1 /= 13.0;
  return mix(C0, C1, T);
}
`,s=`// Author: gre
// License: MIT
// Description: The image breaks into printed halftone dots whose size follows its shades, the dots reshape into the incoming image, then merge back into it
// Tags: dots, pattern, retro

// @range(4, 120) Number of dots across the shorter side
uniform float dots; // = 64.0
// @range(0, 90) Angle of the dot grid, in degrees
uniform float angle; // = 45.0
// @color Color of the paper between the dots
uniform vec4 paper; // = vec4(1.0, 1.0, 1.0, 1.0)

// Dot radius, in cells, of a halftone printing this color (darker is bigger)
float dotRadius(vec4 c) {
  float shade = 1.0 - dot(c.rgb, vec3(0.299, 0.587, 0.114));
  return mix(0.1, 0.74, sqrt(clamp(shade, 0.0, 1.0))) * c.a;
}

vec4 transition(vec2 uv) {
  float h = smoothstep(0.0, 0.3, progress) * (1.0 - smoothstep(0.7, 1.0, progress));
  float t = (progress - 0.3) / 0.4;
  float a = radians(angle);
  mat2 rot = mat2(cos(a), sin(a), -sin(a), cos(a));
  vec2 scale = vec2(ratio, 1.0) * dots / min(ratio, 1.0);
  vec2 g = rot * ((uv - 0.5) * scale);
  vec2 base = floor(g - 0.5) + 0.5;
  vec4 pixel = progress < 0.5 ? getFromColor(uv) : getToColor(uv);
  // the dots of the 4 nearest cells may overlap this point: keep the one it is deepest in
  float best = 1e3;
  vec4 ink = pixel;
  for (int i = 0; i < 4; i++) {
    vec2 center = base + vec2(mod(float(i), 2.0), floor(float(i) / 2.0));
    vec2 cuv = (center * rot) / scale + 0.5;
    vec4 cf = getFromColor(cuv);
    vec4 ct = getToColor(cuv);
    float m = smoothstep(0.0, 1.0, clamp(2.5 * t - 1.5 * cuv.x, 0.0, 1.0));
    // at h = 0, the dots cover their whole cell with the image itself
    float r = mix(0.78, mix(dotRadius(cf), dotRadius(ct), m), h);
    float sd = length(g - center) - r;
    if (sd < best) {
      best = sd;
      ink = mix(pixel, mix(cf, ct, m), h);
    }
  }
  return mix(paper, ink, 1.0 - smoothstep(-0.06, 0.06, best));
}
`,c=`// Author: gre
// License: MIT
// Description: The incoming image spreads over the outgoing one like drops of ink in water, blooming from a few points with curling, wispy edges and a darker rim, until it fills the frame
// Tags: ink, organic, fluid, noise

// @range(1, 8, 1) Number of ink drops
uniform float drops; // = 4.0
// @range(0, 1) How far the curling tendrils reach out of the blooms
uniform float tendrils; // = 0.7
// @range(0, 1) How dark the rim of ink at the front of the blooms is
uniform float rim; // = 0.5
// @param Random seed for the drop positions and the swirls
uniform float seed; // = 3.0

float hash (vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise (vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm (vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
    a *= 0.5;
  }
  return v / 0.9375;
}

vec2 fold (vec2 p) {
  return 1.0 - abs(1.0 - mod(p, 2.0));
}

vec4 transition (vec2 uv) {
  float p = progress;
  vec2 q = vec2(uv.x * ratio, uv.y);
  vec2 o = vec2(seed * 3.1, seed * 1.7);
  vec2 sq = q * 2.2 + o;
  vec2 w1 = vec2(fbm(sq + vec2(0.0, 0.6 * p)), fbm(sq + vec2(5.2, 1.3) - vec2(0.5 * p, 0.0)));
  vec2 w2 = vec2(fbm(sq + 3.0 * w1 + vec2(1.7, 9.2)), fbm(sq + 3.0 * w1 + vec2(8.3, 2.8)));
  float swirl = fbm(sq * 0.8 + 2.5 * w2) - 0.5;
  vec2 flow = w2 - 0.5;
  float amp = 0.05 + 0.35 * tendrils;
  float n = clamp(floor(drops + 0.5), 1.0, 8.0);
  float rimW = 0.1;
  float feather = 0.05;
  float margin = 1.2 * amp + rimW + 0.08; // how far the swirls can pull the front back
  float f = -1e3; // > 0 inside the ink
  float fs = -1e3; // the same, only for the drops already fallen, which fades their haze in
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    if (fi < n) {
      vec2 hs = vec2(fi * 7.13 + seed, fi * 3.71 - seed);
      vec2 c = vec2(mix(0.15, 0.85, hash(hs)) * ratio, mix(0.15, 0.85, hash(hs + 19.7)));
      float start = 0.2 * fi / n;
      float s = clamp((p - start) / (1.0 - start), 0.0, 1.0);
      // distance to the farthest corner: each bloom alone covers the frame in the end
      vec2 m = max(c, vec2(ratio, 1.0) - c);
      float far = length(m) + margin;
      float s3 = s * s * s;
      float r = (far + 0.02) * s * (0.35 + 0.65 * s3 * s3) - 0.02;
      float reach = amp * min(1.0, max(r, 0.0) * 5.0);
      float g = r - length(q - c + 1.3 * reach * flow) + reach * 0.9 * swirl;
      f = max(f, g);
      fs = max(fs, g - 0.15 * (1.0 - min(1.0, s * 12.0)));
    }
  }
  float aa = 0.003;
  float inside = smoothstep(-aa, aa, f);
  float wisp = 1.0 - smoothstep(0.0, 0.08, abs(fbm(sq * 2.0 + 5.0 * w2) - 0.5));
  float soft = smoothstep(-feather, 0.0, fs) * (0.35 + 0.4 * wisp);
  float haze = 0.35 * wisp * (1.0 - smoothstep(0.0, 0.1, -fs));
  float cover = max(inside, max(soft, haze));
  float edge = 1.0 - smoothstep(0.0, rimW, f);
  vec4 to = getToColor(fold(uv - 0.015 * edge * flow / vec2(ratio, 1.0)));
  to.rgb = mix(to.rgb, to.rgb * to.rgb * 0.7, rim * edge);
  return mix(getFromColor(uv), to, cover);
}
`,l=`// Author: gre
// License: MIT
// Description: The camera jumps to light speed: star streaks shoot out from the center and stretch longer and longer while the outgoing image is pulled into a radial smear, then after a flash the incoming image emerges from the center as the streaks shrink back
// Tags: zoom, radial, light, motion-blur, space

// @param Point the camera flies toward, from (0, 0) at the bottom left to (1, 1) at the top right
uniform vec2 center; // = vec2(0.5, 0.5)
// @range(20, 400) Number of star streaks around the center
uniform float streaks; // = 160.0
// @color Color of the streaks and of the flash, added as light
uniform vec4 streakColor; // = vec4(0.78, 0.88, 1.0, 1.0)
// @range(0, 1) Length of the streaks and of the radial smear
uniform float strength; // = 0.6
// @range(0, 1) Brightness of the flash at the peak of the jump
uniform float flash; // = 0.5

const float PI = 3.141592653589793;
const int TAPS = 12;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// one layer of stars: one per angular cell, flying outward and stretched along its ray
float stars(float a, float r, float n, float layer, float travel, float speed, float reach) {
  float cell = floor(a * n);
  float h1 = hash(vec2(cell, layer));
  float h2 = hash(vec2(cell, layer + 17.0));
  float h3 = hash(vec2(cell, layer + 31.0));
  float life = fract(h1 + travel * (0.6 + 0.8 * h2));
  float head = reach * (0.05 + 1.05 * pow(life, 1.4));
  float tail = head * (1.0 - min(0.9, speed * (0.15 + 0.5 * h3)));
  float along = clamp((r - tail) / max(head - tail, 1e-4), 0.0, 1.0);
  float inside = step(tail, r) * (1.0 - smoothstep(head - 0.006, head, r));
  float profile = inside * along * along;
  // thin across the ray, a bit wider away from the center, with a faint halo,
  // faded out before the edges of the cell so that no seam shows between cells
  float f = fract(a * n);
  float cellWidth = 2.0 * PI * r / n;
  float offset = 0.3 + 0.4 * h3;
  float across = (f - offset) * cellWidth;
  float width = min(0.0014 + 0.002 * r / reach, 0.15 * cellWidth);
  float x = across * across / (width * width);
  float line = (exp(-x) + 0.25 * exp(-x / 9.0)) * smoothstep(0.0, 0.2, min(f, 1.0 - f));
  float fade = smoothstep(0.0, 0.2, life) * (1.0 - smoothstep(0.9, 1.0, life));
  return profile * line * fade * (0.4 + 0.6 * h2) * step(0.25, hash(vec2(cell, layer + 43.0)));
}

// an image pulled into a radial smear toward the center: scaled by k, blurred over a fraction b
vec4 smear(vec2 uv, float k, float b, float jitter, bool incoming) {
  if (b <= 0.0 && k >= 1.0) {
    vec4 c = incoming ? getToColor(uv) : getFromColor(uv);
    return vec4(c.rgb * c.a, c.a);
  }
  vec4 sum = vec4(0.0);
  for (int i = 0; i < TAPS; i++) {
    float s = k * (1.0 - b * (float(i) + jitter) / float(TAPS));
    vec2 q = center + (uv - center) * s;
    vec4 c = incoming ? getToColor(q) : getFromColor(q);
    sum += vec4(c.rgb * c.a, c.a);
  }
  return sum / float(TAPS);
}

vec4 transition(vec2 uv) {
  float p = progress;
  vec2 aspect = vec2(ratio, 1.0);
  vec2 d = (uv - center) * aspect;
  float r = length(d);
  // (nudged off zero, where atan is undefined)
  float a = atan(d.y, d.x + 1e-6) / (2.0 * PI) + 0.5;
  vec2 far = max(center, 1.0 - center) * aspect;
  float reach = length(far);

  float speed = sin(PI * p);
  speed *= speed;
  float travel = 3.0 * (p - sin(2.0 * PI * p) / (2.0 * PI));
  float jitter = hash(floor(uv * aspect * 997.0));

  float goOut = smoothstep(0.0, 0.55, p);
  float goIn = 1.0 - smoothstep(0.45, 1.0, p);
  float soft = 0.35 * reach;
  float edge = mix(-soft, reach + soft, smoothstep(0.42, 0.78, p));
  float m = 1.0 - smoothstep(edge - soft, edge, r);
  vec4 before = vec4(0.0);
  vec4 after = vec4(0.0);
  if (m < 1.0) before = smear(uv, 1.0 - 0.3 * strength * goOut * goOut, 0.6 * strength * goOut, jitter, false);
  if (m > 0.0) after = smear(uv, 1.0 - 0.3 * strength * goIn * goIn, 0.6 * strength * goIn, jitter, true);
  vec4 c = mix(before, after, m);
  float dark = p < 0.5 ? speed : speed * speed * speed;
  c.rgb *= 1.0 - 0.65 * (0.5 + 0.5 * strength) * dark;

  float n = max(floor(streaks), 1.0);
  float len = speed * (0.5 + 1.5 * strength);
  float s = stars(a, r, n, 1.0, travel, len, reach);
  s += stars(fract(a + 0.37), r, max(floor(n * 0.71), 1.0), 2.0, travel * 1.3, len, reach);
  float core = r / (0.35 * reach);
  float peak = (p - 0.5) * 9.0;
  float glow = flash * exp(-peak * peak) * speed * (0.35 + 0.9 * exp(-core * core));
  vec3 light = streakColor.rgb * streakColor.a * (2.2 * s * speed + glow);
  // light is added to the image, but adds no opacity
  return c.a > 0.0 ? vec4(clamp(c.rgb / c.a + light, 0.0, 1.0), c.a) : vec4(0.0);
}
`,u=`// Author: gre
// License: MIT
// Description: A black disk appears and grows, bending the outgoing image around it like a heavy mass bends light: the image is stretched into a bright ring at the disk's edge and swallowed until the frame is black, then the disk shrinks back, unbending the incoming image
// Tags: distort, lens, space, circular, dark

// Center of the disk
uniform vec2 center; // = vec2(0.5, 0.5)
// @range(0, 1.5) How strongly the light bends: radius of the lensed ring beyond the disk's edge, in disk radii
uniform float strength; // = 0.6
// @range(0, 1) Brightness of the lensed ring and of the thin ring of light hugging the disk's edge
uniform float glow; // = 0.6
// @color Color of the disk
uniform vec4 hole; // = vec4(0.0, 0.0, 0.0, 1.0)

// how far past the farthest corner the disk grows, so the frame is fully covered for a brief moment
const float OVERSHOOT = 0.12;
// moment the frame is black: the swallow takes a little longer than the release
const float PEAK = 0.55;
const float AA = 0.002;
const vec3 WARM = vec3(1.0, 0.86, 0.68);

// fold the coordinates back into the frame, so the image stays filled without smearing its border
vec2 mirrored(vec2 v) {
  vec2 m = mod(v, 2.0);
  return mix(m, 2.0 - m, step(1.0, m));
}

vec4 transition(vec2 uv) {
  // the disk grows with an accelerating swallow, then shrinks back a little faster: exactly 0 at both ends
  bool swallowing = progress < PEAK;
  float u = swallowing ? progress / PEAK : (1.0 - progress) / (1.0 - PEAK);
  float u2 = u * u;
  float k = u2 * (0.6 + 0.4 * u2);

  vec2 aspect = vec2(ratio, 1.0);
  vec2 far = max(center, 1.0 - center) * aspect;
  float rh = length(far) * (1.0 + OVERSHOOT) * k;
  // radius where the light coming from right behind the disk shows up as a ring
  float re = rh * (1.0 + max(strength, 0.0));

  vec2 d = (uv - center) * aspect;
  float r = max(length(d), 1e-5);
  // a point mass deflects the light by an angle falling off as 1/r
  vec2 q = mirrored(center + d * (1.0 - re * re / (r * r)) / aspect);
  vec4 c = swallowing ? getFromColor(q) : getToColor(q);
  // the shading fades in with the disk, so it is exactly 0 at both ends
  float amount = smoothstep(0.0, 0.04, rh);
  float inner = clamp((r - rh) / (re - rh + 1e-4), 0.0, 1.0);
  c.rgb *= 1.0 - 0.7 * amount * (1.0 - inner * inner * (3.0 - 2.0 * inner));

  float g = max(glow, 0.0) * amount;
  float einstein = (r - re) / (0.3 * (re - rh) + 0.01);
  float photon = max(r - rh, 0.0) / (0.006 + 0.012 * rh);
  float light = g * (0.7 * exp(-einstein * einstein) + 1.6 * exp(-photon * photon));
  c.rgb = min(c.rgb * (1.0 + light) + WARM * (0.35 * light * c.a), vec3(1.0));

  // antialiased horizon, kept inside the disk so it vanishes with it
  float cov = clamp((rh - r) / (2.0 * AA), 0.0, 1.0);
  return mix(c, hole, cov);
}
`,d=`// Author: Matt DesLauriers
// License: MIT
// Description: Blocks of the image are displaced in a glitch that flashes into the incoming image
// Tags: glitch, displace

float random(vec2 co)
{
    float a = 12.9898;
    float b = 78.233;
    float c = 43758.5453;
    float dt= dot(co.xy ,vec2(a,b));
    float sn= mod(dt,3.14);
    return fract(sin(sn) * c);
}
float voronoi( in vec2 x ) {
    vec2 p = floor( x );
    vec2 f = fract( x );
    float res = 8.0;
    for( float j=-1.; j<=1.; j++ )
    for( float i=-1.; i<=1.; i++ ) {
        vec2  b = vec2( i, j );
        vec2  r = b - f + random( p + b );
        float d = dot( r, r );
        res = min( res, d );
    }
    return sqrt( res );
}

vec2 displace(vec4 tex, vec2 texCoord, float dotDepth, float textureDepth, float strength) {
    float b = voronoi(.003 * texCoord + 2.0);
    float g = voronoi(0.2 * texCoord);
    float r = voronoi(texCoord - 1.0);
    vec4 dt = tex * 1.0;
    vec4 dis = dt * dotDepth + 1.0 - tex * textureDepth;

    dis.x = dis.x - 1.0 + textureDepth*dotDepth;
    dis.y = dis.y - 1.0 + textureDepth*dotDepth;
    dis.x *= strength;
    dis.y *= strength;
    vec2 res_uv = texCoord ;
    res_uv.x = res_uv.x + dis.x - 0.0;
    res_uv.y = res_uv.y + dis.y;
    return res_uv;
}

float ease1(float t) {
  return t == 0.0 || t == 1.0
    ? t
    : t < 0.5
      ? +0.5 * pow(2.0, (20.0 * t) - 10.0)
      : -0.5 * pow(2.0, 10.0 - (t * 20.0)) + 1.0;
}
float ease2(float t) {
  return t == 1.0 ? t : 1.0 - pow(2.0, -10.0 * t);
}



vec4 transition(vec2 uv) {
  vec2 p = uv.xy / vec2(1.0).xy;
  vec4 color1 = getFromColor(p);
  vec4 color2 = getToColor(p);
  vec2 disp = displace(color1, p, 0.33, 0.7, 1.0-ease1(progress));
  vec2 disp2 = displace(color2, p, 0.33, 0.5, ease2(progress));
  vec4 dColor1 = getToColor(disp);
  vec4 dColor2 = getFromColor(disp2);
  float val = ease1(progress);
  vec3 gray = vec3(dot(min(dColor2, dColor1).rgb, vec3(0.299, 0.587, 0.114)));
  dColor2 = vec4(gray * 2.0, dColor2.a);
  color1 = mix(color1, dColor2, smoothstep(0.0, 0.5, progress));
  color2 = mix(color2, dColor1, smoothstep(1.0, 0.5, progress));
  return mix(color1, color2, val);
}
`,f=`// Author: gre
// License: MIT
// Description: A straight wipe in any direction, diagonal and soft-edged by default; a smoothness of 0 gives a hard edge
// Tags: wipe, directional

// @param Direction of the wipe
uniform vec2 direction; // = vec2(1.0, -1.0)
// @param Softness of the edge
uniform float smoothness; // = 0.5
 
const vec2 center = vec2(0.5, 0.5);
 
vec4 transition (vec2 uv) {
  vec2 v = normalize(direction);
  v /= abs(v.x)+abs(v.y);
  float d = v.x * center.x + v.y * center.y;
  float m =
    (1.0-step(progress, 0.0)) * // there is something wrong with our formula that makes m not equals 0.0 with progress is 0.0
    (1.0 - smoothstep(-smoothness, 0.0, v.x * uv.x + v.y * uv.y - (d-0.5+progress*(1.+smoothness))));
  return mix(getFromColor(uv), getToColor(uv), m);
}
`,p=`// Author: Forge (after AMD FidelityFX Contrast Adaptive Sharpening, MIT)
// License: MIT
// Description: Contrast-adaptive sharpening: restores the ink lines of upscaled scans without halos on flat colour or text
// Not a transition: \`progress\` is ignored, \`_from\` is the frame.

// @range(0, 1) Sharpening strength
uniform float amount; // = 0.5
uniform float texW; // = 1080.0
uniform float texH; // = 1920.0
// @range(1, 4) Sampling radius in pixels: follows how much the scan is enlarged
uniform float radius; // = 1.0

vec4 transition(vec2 uv) {
  vec2 px = vec2(radius / texW, radius / texH);
  vec3 a = getFromColor(uv + vec2(-px.x, -px.y)).rgb;
  vec3 b = getFromColor(uv + vec2(0.0, -px.y)).rgb;
  vec3 c = getFromColor(uv + vec2(px.x, -px.y)).rgb;
  vec3 d = getFromColor(uv + vec2(-px.x, 0.0)).rgb;
  vec4 E = getFromColor(uv);
  vec3 e = E.rgb;
  vec3 f = getFromColor(uv + vec2(px.x, 0.0)).rgb;
  vec3 g = getFromColor(uv + vec2(-px.x, px.y)).rgb;
  vec3 h = getFromColor(uv + vec2(0.0, px.y)).rgb;
  vec3 i = getFromColor(uv + vec2(px.x, px.y)).rgb;
  vec3 mn = min(min(min(d, e), min(f, b)), h);
  vec3 mn2 = min(mn, min(min(a, c), min(g, i)));
  mn += mn2;
  vec3 mx = max(max(max(d, e), max(f, b)), h);
  vec3 mx2 = max(mx, max(max(a, c), max(g, i)));
  mx += mx2;
  // how much room there is to sharpen without clipping: little on edges already at full contrast
  vec3 amp = clamp(min(mn, 2.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0);
  amp = sqrt(amp);
  vec3 w = amp * (-1.0 / mix(8.0, 5.0, clamp(amount, 0.0, 1.0)));
  vec3 col = (b * w + d * w + f * w + h * w + e) / (1.0 + 4.0 * w);
  return vec4(clamp(col, 0.0, 1.0), E.a);
}
`,m=`// Colour table (n blue slices side by side, red across, green down) read with trilinear interpolation.
uniform float n; // = 33.0
vec3 slice(float b, vec2 rg) { return getToColor(vec2((b * n + rg.x * (n - 1.0) + 0.5) / (n * n), 1.0 - (rg.y * (n - 1.0) + 0.5) / n)).rgb; }
vec4 transition(vec2 uv) {
  vec4 c = getFromColor(uv);
  float z = c.b * (n - 1.0), b0 = floor(z);
  return vec4(mix(slice(b0, c.rg), slice(min(b0 + 1.0, n - 1.0), c.rg), z - b0), 1.0);
}
`,h=`// Forge Studio (own code, MIT like the shaders around it)
// The page of the comic turns: the outgoing picture is rolled over a cylinder that crosses the frame, its white back
// is seen passing, and the next page lies under it with the shadow of the one leaving.

// @range(0.04, 0.4) How round the fold is
uniform float roll; // = 0.17
// @range(-0.6, 0.6) How the page leans while it turns
uniform float lean; // = 0.24

const float PI = 3.14159265;

vec3 back(vec2 uv) {
  // the paper seen from behind: warm white, the print showing faintly through
  vec3 c = getFromColor(uv).rgb;
  float g = dot(c, vec3(0.299, 0.587, 0.114));
  return mix(vec3(0.93, 0.91, 0.86), vec3(g), 0.16);
}
bool inside(vec2 uv) { return uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0; }

vec4 transition(vec2 uv) {
  // lengths in shares of the width, so that the roll is round whatever the frame
  vec2 q = vec2(uv.x, uv.y / ratio), dir = normalize(vec2(1.0, lean * (1.0 - progress)));
  float h = 1.0 / ratio, reach = dir.x + abs(dir.y) * h, r = roll;
  // where the cylinder touches the page, from beyond the right edge to beyond the left one
  float at = mix(reach + 0.001, -PI * r - 0.02, progress), d = dot(q, dir) - at;
  vec4 next = getToColor(uv);
  if (d > r) {
    // not reached by the page any more: the next one, darker near the roll
    float s = smoothstep(0.42, 0.0, d - r) * 0.55 * (1.0 - progress * 0.4);
    return vec4(next.rgb * (1.0 - s), 1.0);
  }
  if (d > 0.0) {
    float a = asin(clamp(d / r, 0.0, 1.0));
    // the back of the page, over the top of the roll, hides its front
    vec2 b = (q + dir * ((PI - a) * r - d)) * vec2(1.0, ratio), f = (q + dir * (a * r - d)) * vec2(1.0, ratio);
    float lit = sqrt(max(0.0, 1.0 - (d / r) * (d / r)));
    if (inside(b)) return vec4(back(b) * (0.62 + 0.38 * lit) + 0.05 * pow(lit, 6.0), 1.0);
    if (inside(f)) return vec4(getFromColor(f).rgb * (0.45 + 0.55 * lit), 1.0);
    return vec4(next.rgb * (0.45 + 0.4 * (1.0 - lit)), 1.0);
  }
  // rolled over and laid flat on the part that has not moved yet
  vec2 b = (q + dir * (PI * r - 2.0 * d + d)) * vec2(1.0, ratio);
  if (inside(b)) return vec4(back(b), 1.0);
  float s = smoothstep(0.12, 0.0, -d) * 0.35;
  // the shadow of what lies over it
  vec2 e = (q + dir * (PI * r - d + 0.05)) * vec2(1.0, ratio);
  if (!inside(b) && inside(e)) s = max(s, 0.3);
  return vec4(getFromColor(uv).rgb * (1.0 - s), 1.0);
}
`,g=`// The picture seen from a little aside: each point moves by its distance (depth map: white = near), and what is in
// front hides what is behind. Walked from the nearest plane to the farthest; the first one met is the one seen.
uniform float sx; // = 0.0
uniform float sy; // = 0.0
uniform float px; // = 0.001
float deep(vec2 uv) { return getToColor(clamp(uv, 0.0, 1.0)).r; }
vec3 art(vec2 uv) { return getFromColor(clamp(uv, 0.0, 1.0)).rgb; }
vec4 transition(vec2 uv) {
  // the edges of the panel stay where they are drawn
  vec2 rim = smoothstep(vec2(0.0), vec2(0.09), min(uv, 1.0 - uv));
  vec2 move = vec2(sx, sy) * rim.x * rim.y, e = vec2(px, px * ratio);
  float last = 1.0, here = 1.0, seen = deep(uv - move * 0.5);
  for (int i = 0; i < 40; i++) {
    if (seen >= here) break;
    last = here; here -= 1.0 / 40.0; seen = deep(uv - move * (here - 0.5));
  }
  // between the last two planes
  float over = seen - here, under = last - deep(uv - move * (last - 0.5));
  float z = mix(here, last, clamp(over / max(0.0001, over + under), 0.0, 1.0));
  vec2 q = uv - move * (z - 0.5);
  // on the side of a figure the camera uncovers what was never drawn: the scenery next to it is carried on, softly,
  // instead of its outline being pulled out
  vec2 g = vec2(deep(q + vec2(e.x * 2.0, 0.0)) - deep(q - vec2(e.x * 2.0, 0.0)), deep(q + vec2(0.0, e.y * 2.0)) - deep(q - vec2(0.0, e.y * 2.0)));
  float steep = length(g), bare = smoothstep(0.05, 0.16, steep) * step(0.0, dot(g, move) * -1.0);
  vec3 c = art(q);
  if (bare > 0.0) {
    vec2 out_ = -g / steep * e, side = vec2(-out_.y / ratio, out_.x * ratio);
    vec3 s = vec3(0.0); float n = 0.0;
    for (int i = 0; i < 4; i++) for (int j = -2; j <= 2; j++) { s += art(q + out_ * (4.0 + float(i) * 3.0) + side * float(j) * 3.0); n += 1.0; }
    c = mix(c, s / n, bare);
  }
  return vec4(c, 1.0);
}
`;function _(e){let t=[],n=/^\s*uniform\s+(float|vec2|vec4|int|bool)\s+(\w+)\s*;\s*\/\/\s*=\s*([^\n]+)$/gm;for(let r;r=n.exec(e);){let e=(r[3].replace(/^\s*[a-z]*vec\d\s*/,``).match(/-?\d*\.?\d+(?:e-?\d+)?/gi)??[]).map(Number),n=r[3].trim().startsWith(`true`)?[1]:r[3].trim().startsWith(`false`)?[0]:e;t.push({name:r[2],type:r[1],def:n})}return t}var v={CrossZoom:i,DirectionalWarp:a,DefocusBlur:o,Halftone:s,InkBleed:c,WarpSpeed:l,GravityLens:u,GlitchDisplace:d,DirectionalWipe:f,Sharpen:p,Lut:m,PageTurn:h,DeepRelief:g},y=`attribute vec2 p; varying vec2 _uv; void main(){ _uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`,b=e=>`precision highp float;
varying vec2 _uv;
uniform sampler2D _from, _to;
uniform float progress, ratio;
vec4 getFromColor(vec2 uv){ return texture2D(_from, uv); }
vec4 getToColor(vec2 uv){ return texture2D(_to, uv); }
${e}
void main(){ gl_FragColor = transition(_uv); }`,x=null,S=null,C=!1,w=new Map,T=null;function E(){if(C)return null;if(S&&!S.isContextLost())return S;if(w.clear(),T=null,x=document.createElement(`canvas`),S=x.getContext(`webgl`,{preserveDrawingBuffer:!0,premultipliedAlpha:!1,antialias:!1}),!S)return C=!0,null;let e=S.createBuffer();S.bindBuffer(S.ARRAY_BUFFER,e),S.bufferData(S.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),S.STATIC_DRAW);let t=()=>{let e=S.createTexture();return S.bindTexture(S.TEXTURE_2D,e),S.texParameteri(S.TEXTURE_2D,S.TEXTURE_MIN_FILTER,S.LINEAR),S.texParameteri(S.TEXTURE_2D,S.TEXTURE_MAG_FILTER,S.LINEAR),S.texParameteri(S.TEXTURE_2D,S.TEXTURE_WRAP_S,S.CLAMP_TO_EDGE),S.texParameteri(S.TEXTURE_2D,S.TEXTURE_WRAP_T,S.CLAMP_TO_EDGE),e};return T=[t(),t()],S.pixelStorei(S.UNPACK_FLIP_Y_WEBGL,!0),S}function D(e){if(w.has(e))return w.get(e);let t=E(),n=v[e];if(!t||!n)return null;let r=(n,r)=>{let i=t.createShader(n);if(t.shaderSource(i,r),t.compileShader(i),!t.getShaderParameter(i,t.COMPILE_STATUS))throw Error(`${e}: ${t.getShaderInfoLog(i)}`);return i},i=null;try{let a=t.createProgram();if(t.attachShader(a,r(t.VERTEX_SHADER,y)),t.attachShader(a,r(t.FRAGMENT_SHADER,b(n))),t.bindAttribLocation(a,0,`p`),t.linkProgram(a),!t.getProgramParameter(a,t.LINK_STATUS))throw Error(`${e}: ${t.getProgramInfoLog(a)}`);let o=_(n),s=new Map;for(let e of[`_from`,`_to`,`progress`,`ratio`,...o.map(e=>e.name)])s.set(e,t.getUniformLocation(a,e));i={prog:a,uniforms:o,loc:s}}catch(e){console.warn(`[forge] transition GPU indisponible`,e)}return w.set(e,i),i}var O=null;function k(){if(O!=null)return O;let e=E();if(!e)return O=!0;let t=e.getExtension(`WEBGL_debug_renderer_info`),n=String(t?e.getParameter(t.UNMASKED_RENDERER_WEBGL):e.getParameter(e.RENDERER));return O=/swiftshader|llvmpipe|software|basic render/i.test(n)}function A(e,t,n=1){let r=e.canvas;if(t<=0||!r.width||k())return!1;e.save(),e.setTransform(1,0,0,1,0,0),e.globalAlpha=1,e.globalCompositeOperation=`copy`;let i=M(e,`Sharpen`,r,r,0,{amount:t,texW:r.width,texH:r.height,radius:n});return e.restore(),i}function j(e,t,n){if(k())return!1;e.save(),e.setTransform(1,0,0,1,0,0),e.globalAlpha=1,e.globalCompositeOperation=`copy`;let r=M(e,`Lut`,e.canvas,t,0,{n});return e.restore(),r}function M(e,t,n,r,i,a){let o=D(t),s=S;if(!o||!s||!x||!T)return!1;let c=n.width,l=n.height;(x.width!==c||x.height!==l)&&(x.width=c,x.height=l),s.viewport(0,0,c,l),s.useProgram(o.prog),s.enableVertexAttribArray(0),s.vertexAttribPointer(0,2,s.FLOAT,!1,0,0),[n,r].forEach((e,t)=>{s.activeTexture(s.TEXTURE0+t),s.bindTexture(s.TEXTURE_2D,T[t]),s.texImage2D(s.TEXTURE_2D,0,s.RGBA,s.RGBA,s.UNSIGNED_BYTE,e)}),s.uniform1i(o.loc.get(`_from`),0),s.uniform1i(o.loc.get(`_to`),1),s.uniform1f(o.loc.get(`progress`),i),s.uniform1f(o.loc.get(`ratio`),c/l);for(let e of o.uniforms){let t=o.loc.get(e.name);if(!t)continue;let n=e.name in a?[a[e.name]]:e.def;e.type===`float`?s.uniform1f(t,n[0]??0):e.type===`int`||e.type===`bool`?s.uniform1i(t,Math.round(n[0]??0)):e.type===`vec2`?s.uniform2f(t,e.def[0]??0,e.def[1]??0):s.uniform4f(t,e.def[0]??0,e.def[1]??0,e.def[2]??0,e.def[3]??1)}return s.drawArrays(s.TRIANGLES,0,6),s.getError()===s.NO_ERROR&&(e.drawImage(x,0,0,c,l),!0)}var N=e({ensureDeep:()=>L}),P=new Map,F=(e,t)=>{let n=e.pages.find(e=>e.id===t.pageId),r=t.rect;return n?`${n.fine??n.mediaId}:${[r.x,r.y,r.w,r.h].map(Math.round).join(`:`)}`:``};function I(e,t){let n=P.get(F(e,t));return n&&typeof n==`object`?n:null}async function L(e,n,r){let i=e.pages.find(e=>e.id===n.pageId),a=F(e,n),o=i&&t(i.mediaId);if(!i||!o)return;let s=P.get(a);if(s)return typeof s==`object`&&(P.delete(a),P.set(a,s)),R.get(a);let c=z(e,n,i,o,a,r).finally(()=>R.delete(a));return R.set(a,c),c}var R=new Map;async function z(e,i,a,o,s,c){P.set(s,`pending`);let l=await r(e,i,c).catch(()=>null);if(!l){P.set(s,`none`);return}let u=i.rect,d=a.fine?t(a.fine):null,f=d??o,p=d?d.width/o.width:1,m=Math.min(1,1600/Math.max(u.w*p,u.h*p)),h=(e,t)=>{let n=document.createElement(`canvas`);return n.width=Math.max(8,Math.round(e)),n.height=Math.max(8,Math.round(t)),{c:n,x:n.getContext(`2d`)}},g=h(u.w*p*m,u.h*p*m),_=h(l.width,l.height);g.x.drawImage(f.img,u.x*p,u.y*p,u.w*p,u.h*p,0,0,g.c.width,g.c.height),_.x.drawImage(l,0,0),_.x.globalCompositeOperation=`lighten`;for(let[e,t]of[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,1],[1,-1],[-1,1]])_.x.drawImage(l,e*1.6,t*1.6);_.x.globalCompositeOperation=`source-over`;let v=l.width/u.w;_.x.fillStyle=`#808080`,_.x.filter=`blur(${Math.max(1,l.width/130)}px)`;for(let e of[...a.letters??[],...i.balloons??[]]){let t=Math.min(e.w,e.h)*.12;_.x.fillRect((e.x-t-u.x)*v,(e.y-t-u.y)*v,(e.w+t*2)*v,(e.h+t*2)*v)}P.set(s,{art:g.c,depth:_.c});let y=[...P].filter(([,e])=>typeof e==`object`);y.length>40&&P.delete(y[0][0]),n()}function B(e,t=1){let n=Math.PI*2*Math.min(1,Math.max(0,e));return[t*Math.sin(n)*(1-.18*Math.cos(n)**2),(1-Math.cos(n))*.22]}var V=.04,H=null;function U(e,t,n,[r,i]){let{width:a,height:o}=t.art,s=V*Math.min(a,o);Math.abs(r)<.002&&Math.abs(i)<.002||(H??=document.createElement(`canvas`),(H.width!==a||H.height!==o)&&(H.width=a,H.height=o),M(H.getContext(`2d`),`DeepRelief`,t.art,t.depth,0,{sx:r*s/a,sy:i*s/o,px:1/a})&&e.drawImage(H,n.x,n.y,n.w,n.h))}export{M as a,B as i,N as n,j as o,U as r,A as s,I as t};