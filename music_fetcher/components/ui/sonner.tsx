import { Toaster as Sonner } from "sonner";
import { useAppStore } from "@/store/useAppStore";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const theme = useAppStore((s) => s.theme);

  return (
    <Sonner
      theme={theme}
      position="top-center"
      offset={68}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast rounded-xl glass-surface text-surface-foreground font-body text-body-sm shadow-glass-card",
          description: "text-surface-on-variant",
          actionButton: "bg-primary text-primary-foreground rounded-full",
          cancelButton: "bg-surface-variant text-surface-on-variant rounded-full",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
