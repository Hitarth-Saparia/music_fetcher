import {
  Component,
  type ErrorInfo,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { GradientWave } from "@/components/ui/gradient-wave";
import { useWaveRuntime } from "@/hooks/useMotionAndLifecycle";
import { useAppStore } from "@/store/useAppStore";

const LIGHT_WAVE_COLORS = [
  "#38bdf8",
  "#ffffff",
  "#38bdf8",
  "#ffffff",
  "#38bdf8",
  "#ffffff",
];

const DARK_WAVE_COLORS = [
  "#0b1220",
  "#38bdf8",
  "#0b1220",
  "#38bdf8",
  "#0b1220",
  "#38bdf8",
];

const WAVE_NOISE_FREQ: [number, number] = [0.0001, 0.0009];
const WAVE_DEFORM = { incline: 0.5, noiseAmp: 250, noiseFlow: 5 };
const LOW_END_DEFORM = { incline: 0.4, noiseAmp: 190, noiseFlow: 3.5 };

interface ErrorBoundaryState {
  hasError: boolean;
}

class WebGLBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Fallback static CSS gradient takes over cleanly
  }

  render(): ReactNode {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export function WaveBackground() {
  const theme = useAppStore((s) => s.theme);
  const { isPlaying, reduceMotion, isLowEndDevice, webglSupported } =
    useWaveRuntime();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [webglHealthy, setWebglHealthy] = useState(true);

  const colors = useMemo(
    () => (theme === "dark" ? DARK_WAVE_COLORS : LIGHT_WAVE_COLORS),
    [theme]
  );

  const deform = useMemo(
    () => (isLowEndDevice ? LOW_END_DEFORM : WAVE_DEFORM),
    [isLowEndDevice]
  );

  // Verify WebGL context actually initialized & cap canvas size on low-end devices
  useEffect(() => {
    if (!webglSupported || reduceMotion) return;
    const timer = window.setTimeout(() => {
      const canvas = wrapperRef.current?.querySelector("canvas");
      if (!canvas || canvas.width === 0 || canvas.height === 0) {
        setWebglHealthy(false);
        return;
      }
      const gl = canvas.getContext("webgl");
      if (!gl || gl.isContextLost()) {
        setWebglHealthy(false);
        return;
      }
      if (isLowEndDevice) {
        const maxW = 720;
        const maxH = 1280;
        if (canvas.width > maxW || canvas.height > maxH) {
          const scale = Math.min(maxW / canvas.width, maxH / canvas.height);
          canvas.width = Math.max(1, Math.floor(canvas.width * scale));
          canvas.height = Math.max(1, Math.floor(canvas.height * scale));
        }
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [webglSupported, reduceMotion, isLowEndDevice, colors]);

  const staticFallback = (
    <div
      aria-hidden="true"
      data-testid="wave-fallback"
      className="pointer-events-none fixed inset-0 z-0 wave-fallback-bg"
    />
  );

  // GradientWave only paints frames while isPlaying=true; when reduced motion is active
  // or WebGL fails, render the static CSS gradient so the blue waves remain visible.
  if (!webglSupported || !webglHealthy || reduceMotion) {
    return staticFallback;
  }

  return (
    <div
      ref={wrapperRef}
      aria-hidden="true"
      data-testid="wave-background"
      data-playing={String(isPlaying)}
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden wave-fallback-bg"
    >
      <WebGLBoundary fallback={staticFallback}>
        <GradientWave
          colors={colors}
          isPlaying={isPlaying}
          noiseFrequency={WAVE_NOISE_FREQ}
          deform={deform}
        />
      </WebGLBoundary>
      {theme === "dark" && (
        <div className="pointer-events-none absolute inset-0 bg-surface/55" />
      )}
    </div>
  );
}
