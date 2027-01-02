import { useEffect, useRef, type ReactNode } from "react";

export default function ConfirmCart({ children, onCancel }: { children: ReactNode; onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    node.showModal();
    return () => { node.close(); previous?.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={ref} className="panel themeConfirm" aria-labelledby="replace-cart-title" onCancel={event => { event.preventDefault(); onCancel(); }}>{children}</dialog>;
}
