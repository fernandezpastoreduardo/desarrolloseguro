import { createContext } from "react";

/** `true` si el contenido de los bloques de este subárbol se pliega (spec de UI 6.3). Lo decide el registro. */
export const ReportFoldContext = createContext(false);
