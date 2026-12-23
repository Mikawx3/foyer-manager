import { createContext, useContext } from "react";

/** Lets the account menu open the "keep my access" sheet that the household shell owns. */
export const KeepAccessContext = createContext<{ open: () => void }>({ open: () => undefined });

export function useKeepAccess() {
  return useContext(KeepAccessContext);
}
