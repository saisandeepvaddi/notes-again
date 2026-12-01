import { ArrowsOutSimpleIcon } from "@phosphor-icons/react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { isZen, setZen, useZen } from "@/lib/zenMode";

export function ZenExit() {
  const zen = useZen();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isZen() && !event.defaultPrevented) {
        setZen(false);
      } else if (
        event.key.toLowerCase() === "f" &&
        event.shiftKey &&
        (event.metaKey || event.ctrlKey)
      ) {
        event.preventDefault();
        setZen(!isZen());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      setZen(false);
    };
  }, []);
  if (!zen) return null;
  return (
    <Button
      size="sm"
      variant="outline"
      className="fixed right-4 bottom-4 z-30 opacity-40 transition-opacity hover:opacity-100 focus-visible:opacity-100"
      onClick={() => setZen(false)}
    >
      <ArrowsOutSimpleIcon /> Exit zen
    </Button>
  );
}
