import { useEffect, useState } from "react";
import { today } from "@/domain/common";

// Base the countdown on the server timestamp rather than the phone's time zone.
export function useMissionDay(updated: string) {
  const [day, setDay] = useState(() => today(new Date(updated)));
  useEffect(() => {
    const offset = Date.parse(updated) - Date.now();
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      const now = Date.now() + offset;
      const current = today(new Date(now));
      setDay(current);
      const midnight = Date.parse(current + "T00:00:00+09:00") + 86400000;
      clearTimeout(timer);
      timer = setTimeout(update, midnight - now + 1);
    }
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [updated]);
  return day;
}
