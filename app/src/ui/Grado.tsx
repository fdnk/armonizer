import type { Papel } from "../core/acordes.ts";

export const ROMANOS = ["I", "II", "III", "IV", "V", "VI", "VII"];
/** El número de un grado dentro del SVG de la rueda. Con el acorde sonando lleva un círculo; la fundamental, además, un aro. */
export const Grado = ({ grado, papel, r }: { grado: number | null; papel: Papel | undefined; r: number }) => (<>
  {papel === "fundamental" && <circle className="aro" r={r * 1.28} />}
  <circle className="luz" r={grado || papel ? r : r * 0.42} />
  {grado && <text y={r * 0.38} style={{ fontSize: r * 1.12 }}>{ROMANOS[grado - 1]}</text>}
</>);
