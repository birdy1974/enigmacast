"use client";

import { useCallback, useEffect, useState } from "react";
import { dataChangeEventName, readList, writeList } from "@/src/lib/browser-data";

export function useLocalList<T>(key: string) {
  const [items, setItems] = useState<T[]>([]);
  const [loaded, setLoaded] = useState(false);
  const refresh = useCallback(() => setItems(readList<T>(key)), [key]);
  useEffect(() => {
    refresh(); setLoaded(true);
    const eventName = dataChangeEventName();
    window.addEventListener(eventName, refresh);
    window.addEventListener("storage", refresh);
    return () => { window.removeEventListener(eventName, refresh); window.removeEventListener("storage", refresh); };
  }, [key, refresh]);
  const save = useCallback((next: T[]) => writeList(key, next), [key]);
  return { items, loaded, save };
}
