/**
 * Datos que la web declara recoger (Transparencia). Textos PROVISIONALES (RS-16 a RS-19), pendientes del abogado. Atribuyen
 * siempre a la web lo declarado: no afirman que se recoja, ni lo califican.
 */
export const DECLARED_DATA_COPY = {
  area: "Transparencia",
  /** RS-17. */
  heading: "Si aceptas, esta web declara que puede recoger:",
  /** RS-16. */
  seeAll: (count: number) => `Ver todo (${count})`,
  /** RS-18: alguna fuente no se leyó por tiempo o por error. */
  incomplete: "Puede faltar algo: no pudimos leer parte de lo que declara esta web.",
  /** RS-19: nombres en llano de cada código. */
  items: {
    precise_location: "Tu ubicación precisa",
    location: "Tu ubicación",
    browsing_data: "Tu navegación por la web (lo que visitas)",
    ip_address: "Tu dirección IP",
    cookie_identifiers: "Identificadores guardados en cookies",
    unique_identifiers: "Identificadores únicos",
    device_identifiers: "Un código que identifica tu dispositivo",
    device_characteristics: "Características de tu dispositivo",
    devices_used: "Los dispositivos que usas",
    interactions: "Lo que haces en la página",
    profile_data: "Datos de tu perfil de usuario",
    email: "Tu correo electrónico",
    phone: "Tu teléfono",
    name: "Tu nombre y apellidos",
    registration_data: "Tus datos de registro",
    personal_data: "Datos personales (sin detallar cuáles)",
  },
} as const;
