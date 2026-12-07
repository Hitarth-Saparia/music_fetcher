import {
  Component,
  type ErrorInfo,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CloudShader } from "@/components/ui/cloud-shader";
import { useWaveRuntime } from "@/hooks/useMotionAndLifecycle";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";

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
    // Fallback animated CSS gradient takes over cleanly
  }

  render(): ReactNode {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function DriftingCloudFallback({ paused }: { paused: boolean }) {
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        paused && "wave-clouds-paused"
      )}
    >
      <div className="wave-cloud-orb wave-cloud-orb-1 -top-24 -left-16 w-[85vw] h-[52vh]" />
      <div className="wave-cloud-orb wave-cloud-orb-2 top-[28%] -right-20 w-[90vw] h-[56vh]" />
      <div className="wave-cloud-orb wave-cloud-orb-3 -bottom-24 left-[5%] w-[95vw] h-[54vh]" />
    </div>
  );
}

export function WaveBackground() {
  const theme = useAppStore((s) => s.theme);
  const useCloudBackdrop = useAppStore((s) => s.useCloudBackdrop);
  const { isForeground, webglSupported } = useWaveRuntime();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [webglHealthy, setWebglHealthy] = useState(true);

  const cloudColors = useMemo(
    () =>
      theme === "dark"
        ? {
            cloudColor: "#78bef5",
            skyTopColor: "#060c18",
            skyBottomColor: "#11284a",
          }
        : {
            cloudColor: "#fbf8f2",
            skyTopColor: "#3876ba",
            skyBottomColor: "#8cbfe8",
          },
    [theme]
  );

  // Verify WebGL context actually compiled and rendered inside CloudShader
  useEffect(() => {
    if (!webglSupported) return;
    const timer = window.setTimeout(() => {
      const canvas = wrapperRef.current?.querySelector("canvas");
      if (!canvas || canvas.width === 0 || canvas.height === 0) {
        setWebglHealthy(false);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [webglSupported]);

  const staticFallback = (
    <div
      aria-hidden="true"
      data-testid="wave-fallback"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden wave-fallback-bg"
    />
  );

  const animatedFallback = (
    <div
      aria-hidden="true"
      data-testid="wave-fallback"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden wave-fallback-bg"
    >
      <DriftingCloudFallback paused={!isForeground} />
    </div>
  );

  if (!useCloudBackdrop) {
    return staticFallback;
  }

  if (!webglSupported || !webglHealthy) {
    return animatedFallback;
  }

  return (
    <div
      ref={wrapperRef}
      aria-hidden="true"
      data-testid="wave-background"
      data-playing={String(isForeground && webglSupported)}
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden wave-fallback-bg"
    >
      <WebGLBoundary fallback={animatedFallback}>
        <CloudShader
          className="h-full w-full"
          speed={isForeground ? 0.9 : 0}
          count={4}
          cloudColor={cloudColors.cloudColor}
          skyTopColor={cloudColors.skyTopColor}
          skyBottomColor={cloudColors.skyBottomColor}
          onError={() => setWebglHealthy(false)}
        />
      </WebGLBoundary>
    </div>
  );
}
