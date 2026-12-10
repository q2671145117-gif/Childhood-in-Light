// Atmospheric Depth Gallery, adapted from 28190e0 (MIT).
// Copyright (c) 2009 - 2025 Codrops. See third-party notices.

varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
