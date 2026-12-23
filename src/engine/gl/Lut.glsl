// Colour table (n blue slices side by side, red across, green down) read with trilinear interpolation.
uniform float n; // = 33.0
vec3 slice(float b, vec2 rg) { return getToColor(vec2((b * n + rg.x * (n - 1.0) + 0.5) / (n * n), 1.0 - (rg.y * (n - 1.0) + 0.5) / n)).rgb; }
vec4 transition(vec2 uv) {
  vec4 c = getFromColor(uv);
  float z = c.b * (n - 1.0), b0 = floor(z);
  return vec4(mix(slice(b0, c.rg), slice(min(b0 + 1.0, n - 1.0), c.rg), z - b0), 1.0);
}
