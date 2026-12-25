import type {
  PublicAuditTransparencyCategoryGroupV1,
  PublicAuditTransparencySignalCodeV1,
} from "@desarrolloseguro/core/public-audit-transparency-v1";
import type { TransparencyIconName } from "../report/blocks/transparency-icons.js";

/** Textos de la spec public-audit-v2-transparency.md («Presentación»). Sin nombres de socios ni calificaciones. */
export const TRANSPARENCY_BLOCK_ID = "transparency";

export const TRANSPARENCY_COPY = {
  title: "Transparencia",
  meaning: "Mira la forma: si las políticas están a mano, si elegir es claro y qué declara el aviso sobre sus socios.",
  zeroWeight: "No cuenta en la nota global todavía",
  noScore: "Sin nota",
  notApplicable: "No aplica",
  subtracts: (points: number) => `Resta ${points} puntos.`,
  capNote: (sum: number, applied: number) => `Las señales suman ${sum} puntos; por los máximos de cada grupo se restan ${applied}.`,
  unmeasuredTitle: "No medido (no resta):",
  provisional: "Provisional",
  provisionalNote: "Nota calculada con las comprobaciones que se pudieron evaluar.",
  score: (value: number) => `${value} de 100`,
  coverage: (resolved: number, total: number) => `${resolved} de ${total} comprobaciones resueltas.`,
  collect: "Los socios que declara este sitio pueden recoger:",
  actions: "También declaran que pueden:",
  partners: (count: number) => `Socios declarados en el aviso: ${count}.`,
  panelPartners: (count: number) => `Socios en el panel del aviso: ${count}.`,
  stringPartners: (count: number) => `Socios en la señal TCF del sitio: ${count}.`,
  disclaimer: "Es lo que se declara en el aviso de este sitio y en la información de sus socios. No hemos comprobado que hayan recibido tus datos.",
  source: (date: string) => `Fuente: aviso de consentimiento de este sitio (${date}).`,
  noList: "Este aviso no presenta una lista de socios en lo que hemos examinado.",
  unreadable: "No hemos podido leer la declaración de socios de este sitio.",
  incomplete: "La lista puede estar incompleta.",
  withoutInformation: (missing: number, total: number) =>
    `La lista puede estar incompleta: no tenemos información de ${missing} de ${total} socios.`,
  declaredBy: (partners: number, total: number) => `${partners} de ${total} socios lo declaran`,
  officialName: "Nombre oficial",
  unknownCategory: (id: number) => `Categoría no reconocida (número ${id})`,
} as const;

type CategoryCopy = { label: string; official: string; icon: TransparencyIconName };

/** Nombres oficiales: TCF Policies, apéndice A. No proceden de la lista de proveedores. */
export const TRANSPARENCY_CATEGORY_COPY: Readonly<Record<PublicAuditTransparencyCategoryGroupV1, Readonly<Record<number, CategoryCopy>>>> = {
  data: {
    1: { label: "Tu dirección IP", official: "IP addresses", icon: "globe" },
    2: { label: "Cómo es tu dispositivo (sistema, idioma, pantalla…)", official: "Device characteristics", icon: "device" },
    3: { label: "Un código que identifica tu dispositivo o navegador", official: "Device identifiers", icon: "tag" },
    4: { label: "Un identificador aproximado creado a partir de las características de tu conexión y tu dispositivo", official: "Probabilistic identifiers", icon: "fingerprint" },
    5: { label: "Un identificador creado con tus datos de acceso (correo o teléfono)", official: "Authentication-derived identifiers", icon: "key" },
    6: { label: "Lo que ves, buscas y pulsas", official: "Browsing and interaction data", icon: "cursor" },
    7: { label: "Datos que tú escribes en formularios o al registrarte", official: "User-provided data", icon: "form" },
    8: { label: "Tu zona aproximada", official: "Non-precise location data", icon: "map" },
    9: { label: "Tu ubicación precisa (menos de 500 metros)", official: "Precise location data", icon: "marker" },
    10: { label: "Perfiles sobre tus intereses o características", official: "Users’ profiles", icon: "person" },
    11: { label: "Tus decisiones de privacidad", official: "Privacy choices", icon: "shield" },
  },
  feature: {
    1: { label: "Juntar estos datos con otros que vienen de fuera de este sitio", official: "Feature 1", icon: "form" },
    2: { label: "Relacionar varios de tus dispositivos", official: "Feature 2", icon: "device" },
    3: { label: "Reconocer tu dispositivo por la información que envía automáticamente", official: "Feature 3", icon: "tag" },
  },
  special_feature: {
    1: { label: "Usar tu ubicación precisa", official: "Special Feature 1", icon: "marker" },
    2: { label: "Pedir datos técnicos a tu dispositivo para reconocerlo («huella del dispositivo»)", official: "Special Feature 2", icon: "fingerprint" },
  },
};

const clicks = (count: number) => `${count} ${count === 1 ? "clic" : "clics"}`;

export const TRANSPARENCY_SIGNAL_TITLES: Readonly<Record<PublicAuditTransparencySignalCodeV1, string>> = {
  "TR-A1": "No encontramos la política de privacidad",
  "TR-A2": "La política de privacidad no se abrió",
  "TR-A3": "El aviso no muestra la lista de terceros",
  "TR-A4": "El aviso no muestra la lista de cookies",
  "TR-B1": "Rechazar cuesta más que aceptar",
  "TR-B2": "Hay opciones ya activadas",
  "TR-B3": "El botón de rechazar se ve menos",
  "TR-B4": "Hay que aceptar el seguimiento o pagar",
  "TR-B5": "El aviso no ofrece un rechazo claro",
  "TR-B6": "Quedan publicidad o seguimiento tras elegir solo lo funcional",
  "TR-C1": "Muchos socios declarados",
  "TR-C2": "Socios sin finalidad declarada",
  "TR-D1": "No se identifica al responsable en el aviso",
  "TR-D2": "El aviso no explica para qué usa los datos",
};

export const TRANSPARENCY_SIGNAL_TEXTS = {
  "TR-A1": "No hemos localizado un enlace en la página de inicio ni en el aviso.",
  "TR-A2": "El enlace respondió con un error o sin contenido en la fecha indicada.",
  "TR-A3": "En el aviso examinado no hemos localizado dónde consultarla.",
  "TR-A4": "En el aviso examinado no hemos localizado dónde consultarla.",
  "TR-B1": (accept: number, reject: number | null) =>
    `Aceptar: ${clicks(accept)}. ${reject === null ? "Rechazar no está en la primera capa." : `Rechazar: ${clicks(reject)}.`}`,
  "TR-B2": (count: number) => count === 1
    ? "El panel presenta 1 finalidad activada antes de elegir."
    : `El panel presenta ${count} finalidades activadas antes de elegir.`,
  "TR-B3": "Aceptar y rechazar no se presentan con el mismo tamaño o formato.",
  "TR-B4": "En el primer paso del aviso, rechazar es de pago y no hemos visto una opción gratuita.",
  // TEXTOS PENDIENTES (dictámenes #43 §8 y §10, y #46): sus literales no están en la rama. Provisionales, como hechos.
  "TR-B5": "No vimos en el aviso un botón para rechazar.",
  "TR-B6": "Tras pulsar la opción de solo lo funcional seguían activas tecnologías de publicidad o seguimiento.",
  "TR-C1": (count: number) => `Socios declarados: ${count}. Restamos a partir de 251; es un criterio interno de nuestro método.`,
  "TR-C2": (count: number) => count === 1 ? "1 socio figura sin ninguna finalidad." : `${count} socios figuran sin ninguna finalidad.`,
  "TR-D1": "En el aviso examinado no figura quién responde del sitio.",
  "TR-D2": "No hemos localizado las finalidades en el aviso examinado.",
} as const;

/** Nombre neutro de cada comprobación, para lo que no se ha medido. */
export const TRANSPARENCY_CHECK_NAMES: Readonly<Record<PublicAuditTransparencySignalCodeV1, string>> = {
  "TR-A1": "Enlace a la política de privacidad",
  "TR-A2": "Que la política de privacidad se abra",
  "TR-A3": "Lista de terceros en el aviso",
  "TR-A4": "Lista de cookies en el aviso",
  "TR-B1": "Si rechazar cuesta más que aceptar",
  "TR-B2": "Opciones ya activadas",
  "TR-B3": "Si el botón de rechazar se ve menos",
  "TR-B4": "Si hay que pagar para rechazar",
  "TR-B5": "No se ofrece un rechazo claro",
  "TR-B6": "Publicidad o seguimiento tras elegir solo lo funcional",
  "TR-C1": "Número de socios declarados",
  "TR-C2": "Socios sin finalidad declarada",
  "TR-D1": "Identificación del responsable en el aviso",
  "TR-D2": "Para qué se usan los datos",
};
