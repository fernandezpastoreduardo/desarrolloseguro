import type {
  PublicAuditTransparencyCategoryGroupV1,
  PublicAuditTransparencyDeclaredDataCodeV1,
  PublicAuditTransparencyDeclaredSourceV1,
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
  wouldSubtract: (points: number) => `Restaría ${points} puntos.`,
  measuredTitle: "Medido sin incidencias:",
  partnersDiffer: "El aviso y la lista técnica dan cifras distintas. Contamos la que el aviso enseña a quien visita la web.",
  capNote: (sum: number, applied: number) => `Las señales suman ${sum} puntos; por los máximos de cada grupo se restan ${applied}.`,
  unmeasuredTitle: "No medido (no resta):",
  provisional: "Provisional",
  provisionalNote: "Nota calculada con las comprobaciones que se pudieron evaluar.",
  score: (value: number) => `${value} de 100`,
  coverage: (resolved: number, total: number) => `${resolved} de ${total} comprobaciones aplicables medidas.`,
  collect: "Los socios que declara este sitio pueden recoger:",
  actions: "También declaran que pueden:",
  partners: (count: number) => `Socios declarados en el aviso: ${count}.`,
  panelPartners: (count: number) => `Socios en el panel del aviso: ${count}.`,
  stringPartners: (count: number) => `Socios en la señal TCF del sitio: ${count}.`,
  /** Dictamen #43 §8, literal. */
  partnerStatement: (count: number) =>
    `El sitio declara ${count} socios en su gestor de consentimiento. No conocemos un número máximo fijado por la normativa. Cuantos más destinatarios se incluyen, más difícil puede resultar comprender de forma específica a quiénes alcanza la elección del usuario. Esta observación es informativa y no determina por sí sola la validez del consentimiento.`,
  /** Dictamen #43 §10, literal con la fecha. */
  listSource: (date: string) =>
    `Fuente: copia de la lista de proveedores cargada por el gestor de consentimiento del sitio durante la observación (${date}). La información describe declaraciones del CMP y no acredita por sí sola que todos los proveedores hayan recibido datos.`,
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
  "TR-A1": "Política de privacidad no localizada",
  "TR-A2": "La política de privacidad no se abrió",
  "TR-A3": "El aviso no muestra la lista de terceros",
  "TR-A4": "El aviso no muestra la lista de cookies",
  "TR-B1": "Rechazar cuesta más que aceptar",
  "TR-B2": "Hay opciones ya activadas",
  "TR-B3": "El botón de rechazar se ve menos",
  "TR-B4": "Alternativa de pago para rechazar en el primer paso",
  "TR-B5": "El aviso no ofrece un rechazo claro",
  "TR-B6": "Quedan publicidad o seguimiento tras elegir solo lo funcional",
  "TR-C1": "Número elevado de socios declarados",
  "TR-C2": "Socios sin finalidad declarada",
  "TR-D1": "No se identifica al responsable en el aviso",
  "TR-D2": "El aviso no explica para qué usa los datos",
};

export const TRANSPARENCY_SIGNAL_TEXTS = {
  // Provisionales: anotados en textos-a-comprobar-por-el-abogado.md. Nunca afirman que la política no exista.
  "TR-A1": (legalTextsRead: boolean) => legalTextsRead
    ? "Los textos legales enlazados desde la portada no incluyen un apartado de privacidad que hayamos podido reconocer durante el análisis."
    : "No hemos encontrado en la portada un enlace a una política de privacidad durante la observación.",
  "TR-A2": "El enlace respondió con un error o sin contenido en la fecha indicada.",
  "TR-A3": "En el aviso examinado no hemos localizado dónde consultarla.",
  "TR-A4": "En el aviso examinado no hemos localizado dónde consultarla.",
  "TR-B1": (accept: number, reject: number | null) =>
    `Aceptar: ${clicks(accept)}. ${reject === null ? "Rechazar no está en la primera capa." : `Rechazar: ${clicks(reject)}.`}`,
  "TR-B2": (count: number) => count === 1
    ? "El panel presenta 1 finalidad activada antes de elegir."
    : `El panel presenta ${count} finalidades activadas antes de elegir.`,
  "TR-B3": "Aceptar y rechazar no se presentan con el mismo tamaño o formato.",
  "TR-B4": "En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo comprobar el comportamiento posterior.",
  // Literales de los dictámenes #43 §3 y #46. La frase sobre «Configurar» del §3 no se usa: no se observa.
  "TR-B5": "El aviso no ofrecía una opción denominada «Rechazar».",
  // El literal cita el rótulo del botón que se pulsó, que no siempre es «Solo cookies técnicas».
  "TR-B6": (buttonLabel: string) => `Después de seleccionar «${buttonLabel}», se observaron tecnologías de seguimiento o publicidad que continuaron instalándose o transmitiéndose. Este resultado describe el comportamiento observado y no determina por sí solo la existencia de una infracción administrativa.`,
  "TR-C1": "Resta a partir de 251 socios declarados: es un criterio interno de transparencia.",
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
  "TR-B4": "Alternativa de pago para rechazar en el primer paso",
  "TR-B5": "No se ofrece un rechazo claro",
  "TR-B6": "Publicidad o seguimiento tras elegir solo lo funcional",
  "TR-C1": "Número de socios declarados",
  "TR-C2": "Socios sin finalidad declarada",
  "TR-D1": "Identificación del responsable en el aviso",
  "TR-D2": "Para qué se usan los datos",
};

export const TRANSPARENCY_DECLARED_DATA_LABELS: Readonly<Record<PublicAuditTransparencyDeclaredDataCodeV1, string>> = {
  personal_data: "Datos personales (sin detallar cuáles)",
  ip_address: "Tu dirección IP",
  cookie_identifiers: "Identificadores guardados en cookies",
  unique_identifiers: "Identificadores únicos",
  device_identifiers: "Un código que identifica tu dispositivo",
  device_characteristics: "Características de tu dispositivo",
  precise_location: "Tu ubicación precisa",
  location: "Tu ubicación",
  browsing_data: "Tu navegación por la web (lo que visitas)",
  profile_data: "Datos de tu perfil de usuario",
  email: "Tu correo electrónico",
  phone: "Tu número de teléfono",
  name: "Tu nombre y apellidos",
  registration_data: "Tus datos de registro",
};

const SOURCE_NAMES: Readonly<Record<PublicAuditTransparencyDeclaredSourceV1, string>> = {
  notice: "el aviso", panel: "el panel del aviso", linked_text: "un texto de cookies enlazado desde él",
};

const sourceList = (sources: readonly PublicAuditTransparencyDeclaredSourceV1[]): string => {
  if (sources.length === 1 && sources[0] === "linked_text") return "un texto de cookies enlazado desde el aviso";
  const names = sources.map((source) => SOURCE_NAMES[source]);
  return names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`;
};

export const TRANSPARENCY_DECLARED_DATA_COPY = {
  title: "Datos que el sitio declara compartir al pulsar «Aceptar»",
  source: (sources: readonly PublicAuditTransparencyDeclaredSourceV1[]) => `Lo dice ${sourceList(sources)}.`,
  read: (sources: readonly PublicAuditTransparencyDeclaredSourceV1[]) => `Hemos leído: ${sourceList(sources)}.`,
  quoteSummary: "Frase del sitio",
  quoteIntro: (source: PublicAuditTransparencyDeclaredSourceV1) =>
    `El sitio lo dice así en ${source === "linked_text" ? "un texto de cookies enlazado desde el aviso" : SOURCE_NAMES[source]}:`,
  note: "Es una declaración del propio sitio. No hemos pulsado «Aceptar» ni comprobado que esos datos se compartan efectivamente.",
  none: "En los textos que hemos leído no hemos reconocido qué datos declara el sitio que se comparten al aceptar.",
} as const;
