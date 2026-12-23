import { describe, expect, it } from "vitest";
import {
  maskPublicAuditLunaPersonalDataV1,
  PUBLIC_AUDIT_LUNA_MASKER_VERSION_V1,
  PublicAuditLunaMaskingErrorV1,
  type PublicAuditLunaMaskingOptionsV1,
} from "./public-audit-luna-evidence-masking-v1.js";

const EMAIL = "[CORREO ENMASCARADO]";
const PHONE = "[TELÉFONO ENMASCARADO]";
const NUMERIC = "[DATO NUMÉRICO ENMASCARADO]";
const DNI = "[DNI ENMASCARADO]";
const NIE = "[NIE ENMASCARADO]";

function maskedText(text: string, options?: PublicAuditLunaMaskingOptionsV1): string {
  return maskPublicAuditLunaPersonalDataV1(text, options).text;
}

function counts(text: string): { maskedEmails: number; maskedPhones: number; maskedNumericData: number } {
  const { maskedEmails, maskedPhones, maskedNumericData } = maskPublicAuditLunaPersonalDataV1(text);
  return { maskedEmails, maskedPhones, maskedNumericData };
}

describe("versión del enmascarador", () => {
  it("expone la versión 2.3.1 (etiquetas DNI y NIE, LV5d)", () => {
    expect(PUBLIC_AUDIT_LUNA_MASKER_VERSION_V1).toBe("2.3.1");
  });
});

describe("enmascarado de correos", () => {
  it.each([
    ["correo simple", "Escribe a contacto@empresa.es hoy", `Escribe a ${EMAIL} hoy`],
    ["puntos, signos + y subdominios", "juan.perez+web@sub.dominio.co.uk", EMAIL],
    ["guiones en dominio", "ana@mi-empresa.com", EMAIL],
    ["entre paréntesis", "(dpo@ejemplo.org)", `(${EMAIL})`],
    ["en mailto", "mailto:info@ejemplo.org", `mailto:${EMAIL}`],
    ["punto final de frase", "Escribe a ana@ejemplo.es.", `Escribe a ${EMAIL}.`],
    ["en una consulta de URL", "https://x.es/?email=ana@ejemplo.es", `https://x.es/?email=${EMAIL}`],
    ["TLD de dos letras en mayúsculas", "ANA@EJEMPLO.ES", EMAIL],
  ])("enmascara %s", (_label, input, expected) => {
    expect(maskedText(input)).toBe(expected);
  });

  it("cuenta cada correo enmascarado", () => {
    expect(maskPublicAuditLunaPersonalDataV1("a@b-c.es y d@e.org")).toEqual({
      text: `${EMAIL} y ${EMAIL}`,
      urlUserinfoRemovals: 0,
      maskedEmails: 2,
      maskedPhones: 0,
      maskedNumericData: 0,
      maskedPersonalIdentifiers: 0,
      maskedDnis: 0,
      maskedNies: 0,
    });
  });

  it.each([
    ["TLD de una sola letra", "a@b.c"],
    ["sin punto en el dominio", "user@localhost"],
    ["sin parte local", "@usuario"],
    ["paquete con ámbito npm", "npm i @types/node"],
    ["versión npm con arroba", "paquete@1.2.3"],
    ["TLD con dígito pegado", "a@b.es1"],
    ["texto sin arroba", "contacto en empresa punto es"],
  ])("no enmascara un falso correo: %s", (_label, input) => {
    expect(maskPublicAuditLunaPersonalDataV1(input)).toEqual({
      text: input,
      urlUserinfoRemovals: 0,
      maskedEmails: 0,
      maskedPhones: 0,
      maskedNumericData: 0,
      maskedPersonalIdentifiers: 0,
      maskedDnis: 0,
      maskedNies: 0,
    });
  });
});

describe("correos: rendimiento con entradas largas sin arroba", () => {
  it("termina en tiempo acotado con prefijos repetitivos sin arroba", () => {
    const input = "a.".repeat(20000) + "a";
    const started = performance.now();
    expect(maskedText(input)).toBe(input);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it("termina en tiempo acotado con signos que no son parte de un correo", () => {
    const input = "!a".repeat(30000) + "@x.es";
    const started = performance.now();
    expect(maskedText(input)).toBe("!a".repeat(29999) + "!" + EMAIL);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it("no enmascara un dominio con guion final ni inicial", () => {
    expect(maskedText("u@x-.es")).toBe("u@x-.es");
    expect(maskedText("u@-x.es")).toBe("u@-x.es");
  });

  it("no toma el correo de una URL con userinfo como correo suelto: el userinfo se elimina antes", () => {
    expect(maskedText("https://usuario@ejemplo.es/ruta")).toBe("https://ejemplo.es/ruta");
  });
});

describe("teléfonos con contexto telefónico o prefijo (etiqueta [TELÉFONO ENMASCARADO])", () => {
  it.each([
    ["precedido de la palabra tel.", "tel. 612 345 678", `tel. ${PHONE}`],
    ["precedido de «teléfono»", "teléfono 612345678", `teléfono ${PHONE}`],
    ["precedido de «llama al»", "Llama al 612345678.", `Llama al ${PHONE}.`],
    ["precedido de «móvil»", "Mi móvil 612 345 678", `Mi móvil ${PHONE}`],
    ["con prefijo 0034 pegado", "0034612345678", PHONE],
    ["con prefijo 0034 y espacios", "0034 612 345 678", PHONE],
  ])("enmascara %s como teléfono", (_label, input, expected) => {
    expect(maskedText(input)).toBe(expected);
  });

  it("cuenta los teléfonos con contexto en maskedPhones y no en maskedNumericData", () => {
    expect(counts("tel. 612 345 678")).toEqual({ maskedEmails: 0, maskedPhones: 1, maskedNumericData: 0 });
  });

  it("una palabra que termina en «tel» (hotel) no da contexto telefónico", () => {
    expect(maskedText("hotel 612 345 678")).toBe(`hotel ${NUMERIC}`);
  });
});

describe("números de nueve cifras sin contexto (etiqueta [DATO NUMÉRICO ENMASCARADO])", () => {
  it.each([
    ["nueve cifras seguidas", "612345678", NUMERIC],
    ["grupos con espacios", "612 345 678", NUMERIC],
    ["grupos con puntos", "612.345.678", NUMERIC],
    ["grupos con guiones", "912-345-678", NUMERIC],
    ["fijo que empieza por 9", "912345678", NUMERIC],
    ["grupos 2-2-2-3", "7 12 34 56 78", NUMERIC],
    ["al final de frase sin contexto", "Ref. 612345678.", `Ref. ${NUMERIC}.`],
    ["dos números seguidos", "612 345 678 712 345 678", `${NUMERIC} ${NUMERIC}`],
  ])("enmascara %s como dato numérico ambiguo", (_label, input, expected) => {
    expect(maskedText(input)).toBe(expected);
  });

  it("cuenta el dato numérico en maskedNumericData y no en maskedPhones", () => {
    expect(counts("612345678")).toEqual({ maskedEmails: 0, maskedPhones: 0, maskedNumericData: 1 });
  });

  it("una palabra que termina en «lo» (pelo) no excluye el número como referencia normativa", () => {
    expect(maskedText("pelo 612345678")).toBe(`pelo ${NUMERIC}`);
  });

  it("no enmascara un número de 9 cifras que no empieza por 6-9", () => {
    expect(maskPublicAuditLunaPersonalDataV1("512345678 y 123456789")).toEqual({
      text: "512345678 y 123456789",
      urlUserinfoRemovals: 0,
      maskedEmails: 0,
      maskedPhones: 0,
      maskedNumericData: 0,
      maskedPersonalIdentifiers: 0,
      maskedDnis: 0,
      maskedNies: 0,
    });
  });

  it("no enmascara ocho cifras ni diez cifras que no formen un número de nueve", () => {
    expect(maskedText("61234567")).toBe("61234567");
    expect(maskedText("6123456789")).toBe("6123456789");
  });

  it("no enmascara una cifra pegada a otra cifra (inicio 0 o dígitos de más)", () => {
    expect(maskedText("0612345678")).toBe("0612345678");
    expect(maskedText("6123456781")).toBe("6123456781");
  });
});

describe("excepciones: referencias normativas, duraciones e identificadores de cookies", () => {
  it("no enmascara un número precedido de una referencia normativa", () => {
    expect(maskedText("según el art. 612345678")).toBe("según el art. 612345678");
  });

  it("no enmascara un número seguido de una duración", () => {
    expect(maskedText("conservar 612345678 días")).toBe("conservar 612345678 días");
  });

  it("no enmascara un identificador técnico de cookie en la misma cláusula", () => {
    expect(maskedText("cookie ttp 612345678")).toBe("cookie ttp 612345678");
  });

  it("sí enmascara un teléfono con contexto aunque haya una cookie en el texto anterior", () => {
    expect(maskedText("cookie ttp. Llama al 612345678")).toBe(`cookie ttp. Llama al ${PHONE}`);
  });

  it("la excepción no se aplica fuera de su cláusula", () => {
    expect(maskedText("cookie ttp. Ref 612345678")).toBe(`cookie ttp. Ref ${NUMERIC}`);
  });
});

describe("teléfonos internacionales (etiqueta [TELÉFONO ENMASCARADO])", () => {
  it.each([
    ["+34 con espacios", "+34 612 345 678", PHONE],
    ["+34 pegado", "+34612345678", PHONE],
    ["+34 con paréntesis", "(+34) 612 34 56 78", `${PHONE}`],
    ["+34 con guiones", "+34-612-345-678", PHONE],
    ["código de otro país", "+1 555 123 4567", PHONE],
    ["código de otro país pegado", "+442079460000", PHONE],
    ["seguido de texto entre paréntesis", "+34 612345678 (oficina)", `${PHONE} (oficina)`],
  ])("enmascara %s", (_label, input, expected) => {
    expect(maskedText(input)).toBe(expected);
  });

  it("cuenta los teléfonos internacionales en maskedPhones", () => {
    expect(maskPublicAuditLunaPersonalDataV1("+34 612345678")).toEqual({
      text: PHONE,
      urlUserinfoRemovals: 0,
      maskedEmails: 0,
      maskedPhones: 1,
      maskedNumericData: 0,
      maskedPersonalIdentifiers: 0,
      maskedDnis: 0,
      maskedNies: 0,
    });
  });

  it("un + con demasiado pocas cifras no se considera teléfono", () => {
    expect(maskedText("+12 34")).toBe("+12 34");
  });
});

describe("sin falsos positivos en URLs, identificadores y cifras", () => {
  it.each([
    ["ruta de URL con número de 9 cifras", "https://ejemplo.es/items/612345678"],
    ["parámetro de URL con número", "https://ejemplo.es/?id=612345678"],
    ["UUID", "550e8400-e29b-41d4-a716-446655440000"],
    ["UUID en mayúsculas", "550E8400-E29B-41D4-A716-446655440000"],
    ["hash SHA-256 hexadecimal", "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"],
    ["marca de tiempo en milisegundos", "1766300000000"],
    ["marca de tiempo ISO", "2026-12-21T10:30:00.000Z"],
    ["fecha dd/mm/aaaa", "21/12/2026"],
    ["fecha con hora", "21/12/2026 10:30"],
    ["dirección IPv4", "192.168.100.200"],
    ["versión semántica", "1.2.3"],
    ["versión de criterios", "criteriaVersion 2026.12.21"],
    ["cifra decimal con miles", "1.234.567,89 €"],
    ["cifras pegadas a letras", "ref612345678x"],
    ["cifras pegadas a guion bajo", "id_612345678"],
    ["identificador con guion", "pedido-612345678"],
    ["hash corto con letras pegadas", "abc612345678def"],
    ["cola de URL tras un número", "612345678/ruta"],
    ["número en un fragmento de ruta con barra", "/612345678/"],
    ["npm con versión y cifras", "pkg@6.12.345678"],
    ["cadena sin datos personales", "Sin datos personales en este texto."],
  ])("no altera %s", (_label, input) => {
    expect(maskPublicAuditLunaPersonalDataV1(input)).toEqual({
      text: input,
      urlUserinfoRemovals: 0,
      maskedEmails: 0,
      maskedPhones: 0,
      maskedNumericData: 0,
      maskedPersonalIdentifiers: 0,
      maskedDnis: 0,
      maskedNies: 0,
    });
  });

  it("enmascara un correo dentro de una URL sin tocar el resto de la URL", () => {
    expect(maskedText("https://ejemplo.es/ayuda/ana@ejemplo.es/detalle")).toBe(
      `https://ejemplo.es/ayuda/${EMAIL}/detalle`,
    );
  });

  it("la cadena vacía devuelve la cadena vacía", () => {
    expect(maskPublicAuditLunaPersonalDataV1("")).toEqual({
      text: "",
      urlUserinfoRemovals: 0,
      maskedEmails: 0,
      maskedPhones: 0,
      maskedNumericData: 0,
      maskedPersonalIdentifiers: 0,
      maskedDnis: 0,
      maskedNies: 0,
    });
  });
});

describe("resultado combinado", () => {
  it("enmascara correos, teléfonos y datos numéricos en un mismo fragmento y cuenta cada uno", () => {
    const result = maskPublicAuditLunaPersonalDataV1(
      "Contacto: ana@ejemplo.es, tel 612 345 678, id 912345678, web https://ejemplo.es/id/550e8400-e29b-41d4-a716-446655440000",
    );
    expect(result).toEqual({
      text: `Contacto: ${EMAIL}, tel ${PHONE}, id ${NUMERIC}, web https://ejemplo.es/id/550e8400-e29b-41d4-a716-446655440000`,
      urlUserinfoRemovals: 0,
      maskedEmails: 1,
      maskedPhones: 1,
      maskedNumericData: 1,
      maskedPersonalIdentifiers: 0,
      maskedDnis: 0,
      maskedNies: 0,
    });
  });

  it("un correo con dígitos no deja restos de teléfono", () => {
    expect(maskedText("usuario612345678@ejemplo.es")).toBe(EMAIL);
  });

  it("es idempotente: un texto ya enmascarado no cambia", () => {
    const once = maskedText("Escribe a ana@ejemplo.es o llama al +34 612 345 678 o al 912345678");
    expect(maskedText(once)).toBe(once);
  });

  it("no depende de un estado global entre llamadas", () => {
    const first = maskPublicAuditLunaPersonalDataV1("ana@ejemplo.es");
    const second = maskPublicAuditLunaPersonalDataV1("ana@ejemplo.es");
    expect(second).toEqual(first);
  });

  it("rechaza una entrada que no es texto", () => {
    expect(() => maskPublicAuditLunaPersonalDataV1(612345678 as unknown as string)).toThrow(
      PublicAuditLunaMaskingErrorV1,
    );
  });
});

describe("etiquetas definitivas entre corchetes (LV5c, dictamen #14 §4.a)", () => {
  it("las etiquetas del enmascarador coinciden con la tabla del dictamen", () => {
    expect([EMAIL, PHONE, NUMERIC]).toEqual([
      "[CORREO ENMASCARADO]",
      "[TELÉFONO ENMASCARADO]",
      "[DATO NUMÉRICO ENMASCARADO]",
    ]);
  });
});

describe("contexto telefónico en inglés (LV5c, dictamen #14 §4.b)", () => {
  it.each([
    ["phone:", "phone: 612 345 678", `phone: ${PHONE}`],
    ["Phone en mayúsculas", "Phone 612345678", `Phone ${PHONE}`],
    ["telephone", "telephone 612345678", `telephone ${PHONE}`],
    ["mobile", "mobile 612 345 678", `mobile ${PHONE}`],
  ])("enmascara como teléfono con contexto %s", (_label, input, expected) => {
    expect(maskedText(input)).toBe(expected);
  });

  it("una palabra inglesa que contiene «phone» no da contexto (headphone)", () => {
    expect(maskedText("headphone 612 345 678")).toBe(`headphone ${NUMERIC}`);
  });

  it("el contexto debe estar vinculado al número: una frase intermedia lo rompe", () => {
    expect(maskedText("phone number is listed below 612345678")).toBe(`phone number is listed below ${NUMERIC}`);
  });
});

describe("números técnicos declarados como necesarios (LV5c, opción preserveTokens)", () => {
  it("conserva el valor declarado tal cual aparece en el texto", () => {
    expect(maskPublicAuditLunaPersonalDataV1("Ref 612345678", { preserveTokens: ["612345678"] })).toEqual({
      text: "Ref 612345678",
      urlUserinfoRemovals: 0,
      maskedEmails: 0,
      maskedPhones: 0,
      maskedNumericData: 0,
      maskedPersonalIdentifiers: 0,
      maskedDnis: 0,
      maskedNies: 0,
    });
  });

  it("conserva también un número con separadores si coincide exactamente", () => {
    expect(maskedText("Ref 612 345 678", { preserveTokens: ["612 345 678"] })).toBe("Ref 612 345 678");
  });

  it("no conserva un número distinto aunque tenga los mismos dígitos con otro formato", () => {
    expect(maskPublicAuditLunaPersonalDataV1("Ref 612 345 678", { preserveTokens: ["612345678"] }).text).toBe(
      `Ref ${NUMERIC}`,
    );
  });

  it("no conserva un teléfono con contexto si el valor no está declarado", () => {
    expect(maskedText("tel. 612345678", { preserveTokens: ["999999999"] })).toBe(`tel. ${PHONE}`);
  });

  it("rechaza una lista con entradas vacías o no textuales", () => {
    expect(() => maskPublicAuditLunaPersonalDataV1("x", { preserveTokens: [""] })).toThrow(
      PublicAuditLunaMaskingErrorV1,
    );
    expect(() => maskPublicAuditLunaPersonalDataV1("x", { preserveTokens: [42 as unknown as string] })).toThrow(
      PublicAuditLunaMaskingErrorV1,
    );
  });
});

describe("DNI y NIE (LV5d; decidido por el abogado, dictamen n.º 15 §8.a, sustituye a la decisión previa del desarrollador 2026-12-23)", () => {

  it.each([
    ["DNI con contexto DNI", "DNI 12345678Z", `DNI ${DNI}`],
    ["DNI con dos puntos", "DNI: 12345678Z", `DNI: ${DNI}`],
    ["DNI con separadores de punto y guion", "DNI: 12.345.678-Z", `DNI: ${DNI}`],
    ["DNI con separadores de espacio", "DNI 12 345 678 Z", `DNI ${DNI}`],
    ["DNI con guion antes de la letra", "DNI 12345678-Z", `DNI ${DNI}`],
    ["NIF de persona física con ocho cifras", "NIF 12345678Z", `NIF ${DNI}`],
    ["documento nacional de identidad", "documento nacional de identidad 12345678Z", `documento nacional de identidad ${DNI}`],
    ["NIE con prefijo X", "NIE X1234567L", `NIE ${NIE}`],
    ["NIE con guion antes de la letra", "NIE X1234567-L", `NIE ${NIE}`],
    ["número de identidad de extranjero", "número de identidad de extranjero Z1234567R", `número de identidad de extranjero ${NIE}`],
    ["documento con DNI", "documento 12345678Z", `documento ${DNI}`],
    ["documento con NIE", "documento Y1234567Z", `documento ${NIE}`],
    ["contexto enlazado por «es»", "DNI es 12345678Z", `DNI es ${DNI}`],
    ["letra de control incorrecta con contexto", "DNI 12345678A", `DNI ${DNI}`],
  ])("enmascara %s", (_label, input, expected) => {
    expect(maskedText(input)).toBe(expected);
  });

  it.each([
    ["separadores mezclados (espacio y punto)", "DNI 12 345.678-Z"],
    ["separadores mezclados (punto y guion)", "DNI 12.345-678-Z"],
    ["NIE con separador tras el prefijo", "NIE X.123.456-L"],
    ["NIE con separador tras el prefijo, espacio", "NIE X 1234567L"],
  ])("no enmascara por separadores no permitidos: %s", (_label, input) => {
    expect(maskPublicAuditLunaPersonalDataV1(input).maskedPersonalIdentifiers).toBe(0);
  });

  it.each([
    ["ocho cifras sin contexto", "12345678Z"],
    ["ocho cifras con separadores sin contexto", "12.345.678-Z"],
    ["NIE sin contexto", "X1234567L"],
    ["letra válida sin contexto", "12345678R"],
    ["NIF de empresa fuera de alcance", "NIF A12345678"],
    ["NIE con contexto de DNI (formato no coincide)", "DNI X1234567L"],
    ["DNI con contexto de NIE (formato no coincide)", "NIE 12345678Z"],
    ["contexto con palabra intermedia", "DNI del titular 12345678Z"],
    ["contexto a más de 24 caracteres", "DNI de la persona titular del sitio web 12345678Z"],
    ["contexto pegado a otra palabra", "ADNI 12345678Z"],
    ["cifras pegadas a dígitos", "DNI 112345678Z"],
    ["cifras pegadas a barra", "DNI/12345678Z"],
    ["ocho cifras con letra y sufijo", "DNI 12345678Z1"],
  ])("no enmascara: %s", (_label, input) => {
    expect(maskPublicAuditLunaPersonalDataV1(input)).toEqual({
      text: input,
      urlUserinfoRemovals: 0,
      maskedEmails: 0,
      maskedPhones: 0,
      maskedNumericData: 0,
      maskedPersonalIdentifiers: 0,
      maskedDnis: 0,
      maskedNies: 0,
    });
  });

  it("cuenta cada DNI o NIE y los separa de los teléfonos y datos numéricos", () => {
    expect(maskPublicAuditLunaPersonalDataV1("DNI 12345678Z, NIE X1234567L, tel. 612345678 y 987654321")).toEqual({
      text: `DNI ${DNI}, NIE ${NIE}, tel. ${PHONE} y ${NUMERIC}`,
      urlUserinfoRemovals: 0,
      maskedEmails: 0,
      maskedPhones: 1,
      maskedNumericData: 1,
      maskedDnis: 1,
      maskedNies: 1,
      maskedPersonalIdentifiers: 2,
    });
  });

  it("conserva el identificador declarado como técnico necesario", () => {
    expect(maskedText("DNI 12345678Z", { preserveTokens: ["12345678Z"] })).toBe("DNI 12345678Z");
  });

  it("no conserva un identificador distinto aunque tenga los mismos dígitos", () => {
    expect(maskedText("DNI 12.345.678-Z", { preserveTokens: ["12345678Z"] })).toBe(`DNI ${DNI}`);
  });

  it("no enmascara un DNI dentro de una URL", () => {
    expect(maskPublicAuditLunaPersonalDataV1("https://x.es/documento/12345678Z").maskedPersonalIdentifiers).toBe(0);
  });
});
