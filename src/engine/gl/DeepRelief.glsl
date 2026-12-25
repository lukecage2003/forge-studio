// The picture seen from a little aside: each point moves by its distance (depth map: white = near), and what is in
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
