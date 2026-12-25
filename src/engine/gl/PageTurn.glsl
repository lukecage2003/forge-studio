// Forge Studio (own code, MIT like the shaders around it)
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
