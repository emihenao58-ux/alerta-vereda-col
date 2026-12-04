import { Info, MapPin, UserRound } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

export type AtribucionReportantePresentacion =
  | { tipo: "nombre"; nombre: string }
  | { tipo: "comunidad" }
  | { tipo: "institucional"; entidad: string };

type InformacionComplementariaProps = {
  referencia?: string | null;
  reportadoPor?: AtribucionReportantePresentacion | null;
};

export function InformacionComplementaria({
  referencia,
  reportadoPor,
}: InformacionComplementariaProps) {
  const referenciaValida = referencia?.trim() || null;
  const atribucionValida = etiquetaAtribucion(reportadoPor);

  if (!referenciaValida && !atribucionValida) return null;

  return (
    <Accordion
      type="single"
      collapsible
      defaultValue=""
      className="reporte-informacion-complementaria"
    >
      <AccordionItem value="informacion" className="reporte-informacion-complementaria-item">
        <AccordionTrigger className="reporte-informacion-complementaria-trigger">
          <span className="reporte-informacion-complementaria-title">
            <Info size={18} aria-hidden="true" />
            Información complementaria
          </span>
        </AccordionTrigger>
        <AccordionContent className="reporte-informacion-complementaria-content">
          <dl>
            {referenciaValida && (
              <div className="reporte-informacion-complementaria-row">
                <dt>
                  <MapPin size={17} aria-hidden="true" />
                  Referencia del lugar
                </dt>
                <dd>{referenciaValida}</dd>
              </div>
            )}
            {atribucionValida && (
              <div className="reporte-informacion-complementaria-row">
                <dt>
                  <UserRound size={17} aria-hidden="true" />
                  Reportado por
                </dt>
                <dd>{atribucionValida}</dd>
              </div>
            )}
          </dl>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

function etiquetaAtribucion(atribucion: AtribucionReportantePresentacion | null | undefined) {
  if (!atribucion) return null;
  if (atribucion.tipo === "comunidad") return "Comunidad";
  if (atribucion.tipo === "nombre") return atribucion.nombre.trim() || null;
  return atribucion.entidad.trim() || null;
}
