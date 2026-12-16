import { useCallback, useState } from "react";
import { scanScripts, type Catalog } from "../lib/catalog";

/**
 * The scripts of the folder, scanned once when the command opens. Tinycast ends the command when
 * its window hides, so every launch scans afresh; `reload` scans again while it stays open.
 */
export function useScripts(directory: string): { catalog: Catalog; reload: () => void } {
  const [catalog, setCatalog] = useState(() => scanScripts(directory));
  const reload = useCallback(() => setCatalog(scanScripts(directory)), [directory]);
  return { catalog, reload };
}
