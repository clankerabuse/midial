import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
export function Menu({
  label,
  icon,
  children,
  cls = "",
  align = "right",
}: {
  label: string;
  icon: ReactNode;
  children: (close: () => void) => ReactNode;
  cls?: string;
  align?: "right" | "left";
}) {
  const ref = useRef<HTMLButtonElement>(null),
    pop = useRef<HTMLDivElement>(null);
  const [open, set] = useState(false);
  function close() {
    set(false);
  }
  useEffect(() => {
    if (!open) return;
    const el = pop.current!,
      rect = ref.current!.getBoundingClientRect();
    el.style.left =
      Math.max(
        6,
        Math.min(
          innerWidth - el.offsetWidth - 6,
          align === "left" ? rect.left : rect.right - el.offsetWidth,
        ),
      ) + "px";
    el.style.top =
      Math.max(
        6,
        Math.min(innerHeight - el.offsetHeight - 6, rect.bottom + 6),
      ) + "px";
    function outside(e: Event) {
      if (
        !el.contains(e.target as Node) &&
        !ref.current?.contains(e.target as Node)
      )
        close();
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        close();
        ref.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", close);
    };
  }, [open]);
  return (
    <>
      <button
        ref={ref}
        aria-label={label}
        title={label}
        className={cls}
        aria-expanded={open}
        onClick={() => set(!open)}
      >
        {icon}
      </button>
      {open &&
        createPortal(
          <div ref={pop} className={"popup " + cls + "-menu"}>
            {children(close)}
          </div>,
          document.body,
        )}
    </>
  );
}
