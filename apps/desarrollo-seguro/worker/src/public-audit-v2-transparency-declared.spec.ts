import { describe, expect, it } from "vitest";
import { parsePublicAuditTransparencyMeasurementV1, PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1 } from "@desarrolloseguro/core";
import {
  publicAuditV2DeclaredDataOf,
  readPublicAuditV2DeclaredData,
  type PublicAuditV2DeclaredFacts,
} from "./public-audit-v2-transparency-declared.js";

const inNotice = (...lines: string[]) => readPublicAuditV2DeclaredData({ notice: [lines.join("\n")], panel: [] });
const codes = (text: string) => inNotice(text).items.map(({ code }) => code);

describe("datos que la web declara recabar si aceptas: lo que sí cuenta", () => {
  it("lee el aviso habitual: los socios como sujeto, con sus datos y a quién nombra", () => {
    expect(inNotice("Con su consentimiento, nosotros y nuestros 889 socios usamos cookies para almacenar y acceder a datos " +
      "personales como su visita en este sitio web, las direcciones IP y los identificadores de cookies.").items).toEqual([
      { code: "browsing_data", recipients: ["partners"], sources: ["notice"] },
      { code: "ip_address", recipients: ["partners"], sources: ["notice"] },
      { code: "cookie_identifiers", recipients: ["partners"], sources: ["notice"] },
      { code: "personal_data", recipients: ["partners"], sources: ["notice"] },
    ]);
  });

  it("cuenta lo que la propia web dice recoger, sin destinatarios", () => {
    expect(inNotice("Si acepta, recogemos su ubicación precisa y sus interacciones con la publicidad.").items).toEqual([
      { code: "precise_location", recipients: [], sources: ["notice"] },
      { code: "interactions", recipients: [], sources: ["notice"] },
    ]);
  });

  it.each([
    ["Compartimos con terceros los dispositivos que utiliza.", "devices_used"],
    ["Nuestros proveedores recopilan datos de interacción.", "interactions"],
    ["We and our partners process your IP address.", "ip_address"],
  ])("%s", (text, code) => {
    expect(codes(text)).toEqual([code]);
  });

  it("los elementos de una lista heredan la frase que la anuncia, y el panel suma su fuente", () => {
    const lead = "Nosotros y nuestros socios tratamos los siguientes datos:";
    expect(readPublicAuditV2DeclaredData({ notice: [`${lead}\n• Dirección IP`], panel: ["Nuestros colaboradores tratan su dirección IP."] })
      .items).toEqual([{ code: "ip_address", recipients: ["partners", "collaborators"], sources: ["notice", "panel"] }]);
  });
});

describe("datos que la web declara recabar si aceptas: redacciones vistas en sitios reales", () => {
  it("«tus visitas al sitio web, interacciones y dispositivos utilizados»", () => {
    expect(codes("Nosotros y nuestros socios usamos cookies o tecnologías similares para almacenar, acceder y procesar datos " +
      "personales como tus visitas al sitio web, interacciones y dispositivos utilizados con arreglo a nuestra Política de Cookies."))
      .toEqual(["browsing_data", "devices_used", "interactions", "personal_data"]);
  });

  it("la frase que anuncia con «:» alcanza al párrafo que la sigue, aunque no sea una lista", () => {
    expect(inNotice("Nosotros y nuestros socios hacemos el siguiente tratamiento de datos:",
      "Almacenar la información en un dispositivo, Datos de localización geográfica precisa e identificación mediante análisis de dispositivos",
      "Iniciar sesión con su número de teléfono").items)
      .toEqual([{ code: "precise_location", recipients: ["partners"], sources: ["notice"] }]);
  });
});

describe("datos que la web declara recabar si aceptas: lo que no se le atribuye", () => {
  it.each([
    // Correo de contacto junto a «terceros».
    "Para cualquier duda sobre las cookies de terceros, escríbanos a nuestro correo electrónico.",
    "Si quiere saber cómo tratan sus datos los terceros, contacte con nosotros en el correo electrónico del delegado.",
    "Usamos cookies de terceros. Nuestro teléfono y correo electrónico figuran en el aviso legal.",
    // Socios de un club, no destinatarios de datos.
    "Si eres socio del club, accede con tu correo electrónico y tu número de teléfono.",
    "Los socios del club reciben en su correo electrónico las ventajas que tratamos para ellos.",
    "Tratamos el nombre y apellidos de los socios de la asociación.",
    // Dejar de hacerlo o negarlo.
    "Hemos decidido que dejamos de compartir su dirección IP con terceros.",
    "Nuestros socios dejarán de acceder a sus datos de localización.",
    "No compartimos su correo electrónico con nuestros socios.",
    "Si rechaza, nosotros y nuestros socios solo tratamos su dirección IP.",
    "Puede pedir que nuestros socios supriman sus datos personales.",
    // Definiciones genéricas de cookie.
    "Una cookie es un pequeño archivo que almacena datos como su dirección IP cuando usted visita una web.",
    "Las cookies son ficheros que permiten a terceros recoger datos de navegación.",
    "A cookie is a small file that lets third parties collect your browsing data.",
    // Sin actor que recabe nada.
    "Los enlaces de terceros pueden llevarle a páginas que traten datos personales.",
  ])("%s", (text) => {
    expect(codes(text)).toEqual([]);
  });

  it("los terceros que solo califican a las cookies no son destinatarios", () => {
    expect(inNotice("Usamos cookies propias y de terceros para analizar sus hábitos de navegación.").items)
      .toEqual([{ code: "browsing_data", recipients: [], sources: ["notice"] }]);
  });

  it("no publica ningún texto del sitio: solo códigos, destinatarios y fuentes", () => {
    const published = JSON.stringify(inNotice("Acme Ads y otros socios tratan su dirección IP."));
    expect(published).not.toContain("Acme");
  });
});

describe("estado de la lista: qué se leyó, qué no y por qué", () => {
  const facts = (changes: Partial<PublicAuditV2DeclaredFacts> = {}): PublicAuditV2DeclaredFacts => ({
    accepts: true, noticeShown: true, pageComplete: true, noticeFailure: null,
    noticeText: "Nosotros y nuestros socios tratamos su dirección IP.",
    panel: { status: "read", text: "Nuestros socios usan sus datos de navegación." }, ...changes,
  });
  const published = (changes: Partial<PublicAuditV2DeclaredFacts>) => {
    const declaredData = publicAuditV2DeclaredDataOf(facts(changes));
    // Lo que sale cumple el contrato cerrado de core.
    parsePublicAuditTransparencyMeasurementV1({
      measurementVersion: "public-audit-transparency-v1", observedAt: "2026-12-26T10:00:00.000Z", declaration: null, declaredData,
      signals: PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.map((code) => ({ code, state: "not_measured" })),
    });
    return declaredData;
  };

  it("junta aviso y panel en el orden del catálogo", () => {
    expect(published({})).toEqual({ status: "declared", reason: null, sourcesRead: ["notice", "panel"], sourcesNotRead: [],
      items: [{ code: "browsing_data", recipients: ["partners"], sources: ["panel"] },
        { code: "ip_address", recipients: ["partners"], sources: ["notice"] }] });
  });

  it.each(["time_limit", "read_error", "not_offered"] as const)("con el panel sin leer (%s) lo dice", (reason) => {
    expect(published({ panel: { status: "not_read", reason, step: "button" } })).toMatchObject(
      { status: "declared", sourcesRead: ["notice"], sourcesNotRead: [{ source: "panel", reason }] });
  });

  it("sin intento de panel cuenta como falta de tiempo", () => {
    expect(published({ panel: null }).sourcesNotRead).toEqual([{ source: "panel", reason: "time_limit" }]);
  });

  it("sin nada reconocido no afirma datos", () => {
    expect(published({ noticeText: "Usamos cookies.", panel: null })).toMatchObject({ status: "none_recognized", items: [] });
  });

  it.each([
    [{ noticeShown: false }, "not_applicable", "no_notice"],
    [{ noticeShown: false, pageComplete: false }, "unreadable", "notice_unread"],
    [{ noticeShown: null }, "unreadable", "notice_unread"],
    [{ accepts: false }, "not_applicable", "no_accept_option"],
    [{ noticeText: null }, "unreadable", "notice_unread"],
    [{ noticeText: null, noticeFailure: "time_limit" }, "unreadable", "time_limit"],
    [{ noticeText: null, noticeFailure: "read_error" }, "unreadable", "read_error"],
  ] as const)("%j: %s, %s", (changes, status, reason) => {
    expect(published(changes)).toEqual({ status, reason, sourcesRead: [], sourcesNotRead: [], items: [] });
  });
});
