import type { ReactNode } from "react";
import type { Funcion } from "../core/funciones.ts";

/** Dibujos propios en una caja de 24×24. Las clases t1 y t2 son los colores; lo demás toma el del texto. */
const DIBUJO: Record<Funcion, ReactNode> = {
  puerto: <g fill="none" stroke="currentColor" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round"><circle cx={12} cy={4.6} r={2.3} /><path d="M12 7v14M8 10.500h8M3.500 13.500c.5 4.700 4 7.500 8.500 7.500s8-2.800 8.500-7.500M2 16.500l1.500-3 3 1.700M22 16.500l-1.500-3-3 1.700" /></g>,
  viaje: <><path className="t1" d="M11 2v12.500H3.500z" /><path className="t1" opacity={0.7} d="M13 5v9.500h7z" /><path fill="currentColor" d="M2 16.500h20L18.500 22h-13z" /></>,
  ola: <path className="t2" d="M1 21c3.500-1.500 4.200-4.300 4.800-8C6.700 7 10.500 3 16 3c3.700 0 6.200 2 7 5.200-2.200-1.700-5.700-1.700-6.700.8-1.200 3.200 1.500 6.200 6.700 6.800V21z" />,
  paso: <><path className="t3" d="M1.500 12.500C5 6.500 12 5.500 17 10.500L22.500 6v13L17 14.500C12 19.500 5 18.500 1.500 12.500z" /><circle className="ojo" cx={7} cy={11.500} r={1.500} /></>,
  isla: <><path fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" d="M12 18c-.6-4 0-7 1.500-10" /><path className="t3" d="M13.500 8.500C11.500 4 7.500 3 4 6.500c3.500-.5 6.500 0 9.500 2zM13.500 8.500c0-4.500 4-6.500 8-4-3.500.5-6 1.800-8 4zM13.500 8.500c3.500-1.500 7 .3 7.500 4.500-2-2.700-4.300-4-7.500-4.500zM13.500 8.500c-3.700-.3-6.500 1.800-6.500 5.500 1.700-2.700 3.700-4.500 6.500-5.500z" /><path className="t4" d="M2 21.500c2-3.500 6-4.500 10-4.500s8 1 10 4.500z" /></>,
};
/** Para usar dentro de otro SVG, centrado en el origen. */
export const Simbolo = ({ de, lado, y = 0 }: { de: Funcion; lado: number; y?: number }) => <g className="simbolo" transform={`translate(${-lado / 2} ${y - lado / 2}) scale(${lado / 24})`}>{DIBUJO[de]}</g>;
export const Emblema = ({ de }: { de: Funcion }) => <svg className="simbolo" viewBox="0 0 24 24" aria-hidden="true">{DIBUJO[de]}</svg>;
