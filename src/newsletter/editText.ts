import { createContext } from "react";

export type TextField = "title" | "body" | "signature" | "caption" | "kicker";
/** When set (in the editor), the sheet's text can be typed right on the paper. */
export const EditTextCtx = createContext<((field: TextField, value: string) => void) | null>(null);
