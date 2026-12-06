import { Component, type ErrorInfo, type ReactNode, useState } from "react";
import { CloudShader } from "@/components/CloudShader";
import { usePlayerStore } from "@/store/usePlayerStore";

class WebGLGuard extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(_err: Error, _info: ErrorInfo) {}
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

export function PlayerBackdrop() {
  const theme = usePlayerStore((s) => s.theme);
  const useCloudBackdrop = usePlayerStore((s) => s.useCloudBackdrop);
  const [shaderOk, setShaderOk] = useState(true);

  const staticGradient = (
    <div
      aria-hidden="true"
      className={
        theme === "dark"
          ? "pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.28),_transparent_58%),linear-gradient(180deg,_#102542_0%,_#0B1220_70%)]"
          : "pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.42),_transparent_62%),linear-gradient(180deg,_#E0F2FE_0%,_#FFFFFF_72%)]"
      }
    />
  );

  if (!useCloudBackdrop || !shaderOk) {
    return staticGradient;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      <WebGLGuard fallback={staticGradient}>
        <CloudShader
          className="h-full w-full"
          speed={1.35}
          count={6}
          cloudColor={theme === "dark" ? "#78bef5" : "#fbf8f2"}
          skyTopColor={theme === "dark" ? "#060c18" : "#3876ba"}
          skyBottomColor={theme === "dark" ? "#11284a" : "#8cbfe8"}
          ignoreReducedMotion
          onError={() => setShaderOk(false)}
        />
      </WebGLGuard>
    </div>
  );
}
