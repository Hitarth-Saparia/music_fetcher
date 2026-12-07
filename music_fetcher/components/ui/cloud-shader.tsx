"use client";

import React, { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export type CloudShaderProps = {
  className?: string;
  children?: React.ReactNode;
  /** Animation speed multiplier. 1 = default drift. */
  speed?: number;
  /** Number of clouds (1-6). */
  count?: number;
  /** Cloud tint color (hex or rgb string). */
  cloudColor?: string;
  /** Sky color at the top (hex or rgb string). */
  skyTopColor?: string;
  /** Sky color at the bottom (hex or rgb string). */
  skyBottomColor?: string;
  /** Animate even when OS reduced-motion preference is enabled. */
  ignoreReducedMotion?: boolean;
  /** Called if WebGL initialization or shader compilation fails. */
  onError?: () => void;
};

const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Original cloud shader for Aceternity UI.
// Each cloud is an asymmetric envelope (dome top, flat base) filled with
// domain-warped billow noise. A second density sample above the pixel
// approximates self-shadowing. Clouds drift horizontally and wrap around.
const FRAG = `
precision mediump float;

varying vec2 v_uv;

uniform vec2 u_res;
uniform float u_time;
uniform float u_count;
uniform vec3 u_cloud;
uniform vec3 u_skyTop;
uniform vec3 u_skyBottom;

const mat2 R = mat2(0.80, 0.60, -0.60, 0.80);

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 4375.5453);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 3; i++) {
    sum += amp * vnoise(p);
    p = R * p * 2.03 + 19.19;
    amp *= 0.5;
  }
  return sum;
}

// billow noise: sharp puffy ridges, like cauliflower cloud tops
float billow(vec2 p) {
  float sum = 0.0;
  float amp = 0.50;
  for (int i = 0; i < 4; i++) {
    sum += amp * (1.0 - abs(2.0 * vnoise(p) - 1.0));
    p = R * p * 2.11 + 13.37;
    amp *= 0.5;
  }
  return sum;
}

float fbm2(vec2 p) {
  float sum = 0.52 * vnoise(p);
  p = R * p * 2.03 + 19.19;
  return sum + 0.26 * vnoise(p);
}

float billow2(vec2 p) {
  float sum = 0.54 * (1.0 - abs(2.0 * vnoise(p) - 1.0));
  p = R * p * 2.11 + 13.37;
  return sum + 0.27 * (1.0 - abs(2.0 * vnoise(p) - 1.0));
}

// raw density for one cloud at point p
float cloudDensity(vec2 p, vec2 c, vec2 r, float seed, float t) {
  vec2 q = p - c;

  // smooth envelope: dome above center, softer flat base below (no hard crease at q.y == 0)
  float ry = mix(r.y * 0.48, r.y, smoothstep(-0.08 * r.y, 0.08 * r.y, q.y));
  float env = 1.0 - length(vec2(q.x / r.x, q.y / ry));
  if (env < -0.24) return env;

  // domain-warped billow detail, moves with the cloud, evolves slowly
  vec2 dp = q * (2.4 / r.x) + seed;
  dp += 0.6 * vec2(
    fbm(dp * 1.4 + t * 0.04),
    fbm(dp * 1.4 + 7.7 - t * 0.03)
  );
  float detail = billow(dp * 1.6);

  return env + (detail - 0.62) * 0.62;
}

// lightweight density sample used strictly for overhead self-shadowing
float cloudDensityShadow(vec2 p, vec2 c, vec2 r, float seed, float t) {
  vec2 q = p - c;
  float ry = mix(r.y * 0.48, r.y, smoothstep(-0.08 * r.y, 0.08 * r.y, q.y));
  float env = 1.0 - length(vec2(q.x / r.x, q.y / ry));
  if (env < -0.24) return env;

  vec2 dp = q * (2.4 / r.x) + seed;
  dp += 0.6 * vec2(
    fbm2(dp * 1.4 + t * 0.04),
    fbm2(dp * 1.4 + 7.7 - t * 0.03)
  );
  float detail = billow2(dp * 1.6);

  return env + (detail - 0.62) * 0.62;
}

// shades one cloud and blends it over the current color
vec3 shadeCloud(vec3 color, vec3 sky, vec2 p, vec2 c, vec2 r, float seed, float t, float dist) {
  float d = cloudDensity(p, c, r, seed, t);
  if (d < 0.02) return color;

  // sample density toward the sun (straight up) for self-shadowing
  float dUp = cloudDensityShadow(p + vec2(0.0, r.y * 0.55), c, r, seed, t);
  float occl = clamp((dUp - d) * 1.1 + d * 0.55, 0.0, 1.0);

  vec3 lit = u_cloud * 1.04;
  vec3 shadow = mix(u_cloud * 0.60, sky, 0.38);
  vec3 cloudCol = mix(lit, shadow, occl * 0.85);

  float alpha = smoothstep(0.02, 0.38, d);

  // silver lining on thin edges
  float rim = smoothstep(0.02, 0.14, d) * (1.0 - smoothstep(0.14, 0.40, d));
  cloudCol += rim * 0.10;

  // atmospheric perspective: far clouds fade into the sky
  cloudCol = mix(cloudCol, sky, dist * 0.35);
  alpha *= mix(1.0, 0.8, dist);

  return mix(color, cloudCol, alpha);
}

// one drifting cloud: horizontal wrap + gentle vertical bob
vec3 cloudPass(vec3 color, vec3 sky, vec2 p, float aspect, float t,
               float spd, float phase, float y, vec2 r, float seed, float dist) {
  float cx = mix(-r.x - 0.25, aspect + r.x + 0.25, fract(t * spd + phase));
  float cy = y + sin(t * 0.05 + phase * 6.2831) * 0.012;
  return shadeCloud(color, sky, p, vec2(cx, cy), r, seed, t, dist);
}

void main() {
  float aspect = u_res.x / u_res.y;
  vec2 p = vec2(v_uv.x * aspect, v_uv.y);
  float t = u_time;

  vec3 sky = mix(u_skyBottom, u_skyTop, v_uv.y);
  vec3 color = sky;

  // faint haze band near the horizon
  color = mix(color, u_skyBottom * 1.06, smoothstep(0.35, 0.0, v_uv.y) * 0.5);

  // soft sun/moon glow, upper area (adapts cleanly for dark mode sky)
  float skyLum = dot(u_skyTop, vec3(0.299, 0.587, 0.114));
  vec3 glowCol = skyLum < 0.25 ? vec3(0.42, 0.72, 1.0) : vec3(1.0, 0.95, 0.82);
  float glowStrength = skyLum < 0.25 ? 0.16 : 0.28;
  vec2 sunPos = vec2(aspect * 0.78, 0.92);
  float sunDist = length(p - sunPos);
  color += glowCol * exp(-sunDist * sunDist * 5.0) * glowStrength;

  // soft upper-sky atmospheric wisps (avoid harsh compressed horizontal streak lines)
  float cirrusBand = smoothstep(0.55, 0.8, v_uv.y) * (1.0 - smoothstep(0.9, 1.0, v_uv.y));
  if (cirrusBand > 0.01) {
    float streak = fbm(vec2(p.x * 1.4 - t * 0.006, p.y * 3.2));
    float wisp = smoothstep(0.54, 0.80, streak) * cirrusBand;
    color = mix(color, u_cloud * 0.98, wisp * 0.16);
  }

  // keep cloud silhouettes well proportioned on narrow portrait phones
  float wScale = mix(0.58, 1.0, smoothstep(0.45, 1.2, aspect));

  // far layer: small, high, slow
  if (u_count > 5.5) {
    color = cloudPass(color, sky, p, aspect, t, 0.006, 0.10, 0.84, vec2(0.20 * wScale, 0.10), 43.7, 1.0);
  }
  if (u_count > 4.5) {
    color = cloudPass(color, sky, p, aspect, t, 0.008, 0.62, 0.73, vec2(0.24 * wScale, 0.12), 71.3, 0.85);
  }

  // middle layer
  if (u_count > 3.5) {
    color = cloudPass(color, sky, p, aspect, t, 0.011, 0.33, 0.60, vec2(0.34 * wScale, 0.16), 17.3, 0.55);
  }
  if (u_count > 2.5) {
    color = cloudPass(color, sky, p, aspect, t, 0.013, 0.80, 0.47, vec2(0.30 * wScale, 0.15), 29.9, 0.45);
  }

  // near layer: big, low, fast
  if (u_count > 1.5) {
    color = cloudPass(color, sky, p, aspect, t, 0.016, 0.05, 0.35, vec2(0.46 * wScale, 0.20), 91.1, 0.15);
  }
  color = cloudPass(color, sky, p, aspect, t, 0.020, 0.48, 0.20, vec2(0.56 * wScale, 0.24), 57.2, 0.0);

  // subtle 1-LSB dither to prevent 8-bit sky banding on OLED/AMOLED screens
  color += (hash(gl_FragCoord.xy) - 0.5) / 255.0;

  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

function parseHex(color: string): [number, number, number] {
  const value = color.trim();
  if (value.startsWith("#")) {
    const hex = value.slice(1);
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16) / 255,
        parseInt(hex[1] + hex[1], 16) / 255,
        parseInt(hex[2] + hex[2], 16) / 255,
      ];
    }
    return [
      parseInt(hex.slice(0, 2), 16) / 255,
      parseInt(hex.slice(2, 4), 16) / 255,
      parseInt(hex.slice(4, 6), 16) / 255,
    ];
  }
  const rgb = value.match(/[\d.]+/g);
  if (rgb && rgb.length >= 3) {
    return [Number(rgb[0]) / 255, Number(rgb[1]) / 255, Number(rgb[2]) / 255];
  }
  return [0.95, 0.95, 0.95];
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export const CloudShader = ({
  className,
  children,
  speed = 1,
  count = 6,
  cloudColor = "#fbf8f2",
  skyTopColor = "#3876ba",
  skyBottomColor = "#8cbfe8",
  ignoreReducedMotion = false,
  onError,
}: CloudShaderProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paramsRef = useRef({
    speed,
    count,
    cloudRgb: parseHex(cloudColor),
    skyTopRgb: parseHex(skyTopColor),
    skyBottomRgb: parseHex(skyBottomColor),
    ignoreReducedMotion,
    onError,
    dirty: true,
    wake: undefined as (() => void) | undefined,
  });

  paramsRef.current = {
    speed,
    count,
    cloudRgb: parseHex(cloudColor),
    skyTopRgb: parseHex(skyTopColor),
    skyBottomRgb: parseHex(skyBottomColor),
    ignoreReducedMotion,
    onError,
    dirty: true,
    wake: paramsRef.current.wake,
  };
  paramsRef.current.wake?.();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      paramsRef.current.onError?.();
    };
    canvas.addEventListener("webglcontextlost", handleContextLost);

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      premultipliedAlpha: false,
      powerPreference: "low-power",
    });
    if (!gl) {
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      paramsRef.current.onError?.();
      return;
    }

    const vert = compile(gl, gl.VERTEX_SHADER, VERT);
    const frag = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vert || !frag) {
      paramsRef.current.onError?.();
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      paramsRef.current.onError?.();
      return;
    }
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.bindAttribLocation(program, 0, "a_pos");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      paramsRef.current.onError?.();
      return;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const loc = {
      res: gl.getUniformLocation(program, "u_res"),
      time: gl.getUniformLocation(program, "u_time"),
      count: gl.getUniformLocation(program, "u_count"),
      cloud: gl.getUniformLocation(program, "u_cloud"),
      skyTop: gl.getUniformLocation(program, "u_skyTop"),
      skyBottom: gl.getUniformLocation(program, "u_skyBottom"),
    };

    let frame = 0;
    let timer = 0;
    let running = true;
    const FRAME_INTERVAL_MS = 100;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const resize = () => {
      // Cap DPR & 120K pixel budget + 10 FPS sleep-gap for cool mobile GPU temps
      const rawDpr = Math.min(window.devicePixelRatio || 1, 1);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const cssPixels = Math.max(1, width * height);
      const maxPixels = 120_000;
      const scale =
        cssPixels * rawDpr * rawDpr > maxPixels
          ? Math.sqrt(maxPixels / cssPixels)
          : rawDpr;
      const w = Math.max(1, Math.floor(width * scale));
      const h = Math.max(1, Math.floor(height * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(loc.res, w, h);
      paramsRef.current.dirty = true;
      scheduleNow();
    };

    let last = performance.now();
    let elapsed = 0;

    const scheduleNow = () => {
      if (!running || document.hidden || frame !== 0) return;
      if (timer !== 0) {
        window.clearTimeout(timer);
        timer = 0;
      }
      frame = requestAnimationFrame(draw);
    };

    const draw = (now: number) => {
      frame = 0;
      if (!running || document.hidden) {
        return;
      }
      const p = paramsRef.current;
      const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
      last = now;
      const animating = p.speed > 0 && (!reduceMotion || p.ignoreReducedMotion);
      if (animating) {
        elapsed += dt * p.speed;
      }
      if (animating || p.dirty) {
        p.dirty = false;
        gl.uniform1f(loc.time, elapsed);
        gl.uniform1f(loc.count, Math.min(4, Math.max(1, p.count)));
        gl.uniform3f(loc.cloud, p.cloudRgb[0], p.cloudRgb[1], p.cloudRgb[2]);
        gl.uniform3f(loc.skyTop, p.skyTopRgb[0], p.skyTopRgb[1], p.skyTopRgb[2]);
        gl.uniform3f(
          loc.skyBottom,
          p.skyBottomRgb[0],
          p.skyBottomRgb[1],
          p.skyBottomRgb[2],
        );
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (animating && running && !document.hidden) {
        timer = window.setTimeout(() => {
          timer = 0;
          if (running && !document.hidden && frame === 0) {
            frame = requestAnimationFrame(draw);
          }
        }, FRAME_INTERVAL_MS);
      }
    };

    paramsRef.current.wake = scheduleNow;

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const onVisibility = () => {
      if (document.hidden) {
        if (timer !== 0) {
          window.clearTimeout(timer);
          timer = 0;
        }
        if (frame !== 0) {
          cancelAnimationFrame(frame);
          frame = 0;
        }
        return;
      }
      if (running) {
        last = performance.now();
        paramsRef.current.dirty = true;
        scheduleNow();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    if (!document.hidden) {
      scheduleNow();
    }

    return () => {
      running = false;
      paramsRef.current.wake = undefined;
      document.removeEventListener("visibilitychange", onVisibility);
      if (timer !== 0) {
        window.clearTimeout(timer);
      }
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vert);
      gl.deleteShader(frag);
    };
  }, []);

  return (
    <div
      className={cn(
        "relative h-full min-h-80 w-full overflow-hidden",
        className,
      )}
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full will-change-transform [transform:translateZ(0)]"
      />
      {children ? (
        <div className="relative z-10 flex h-full w-full items-center justify-center">
          {children}
        </div>
      ) : null}
    </div>
  );
};

export default CloudShader;
