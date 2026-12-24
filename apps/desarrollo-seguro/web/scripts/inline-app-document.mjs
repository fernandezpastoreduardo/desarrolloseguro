// Incrusta en el index.html de /app/ lo que bloquea el primer pintado: theme.js, el guion de arranque y la
// hoja de entrada (agentic-guidelines/desarrollo-seguro/app-html-incrustado.md). La CSP autoriza cada uno por
// el hash del texto exacto incrustado; cualquier cosa inesperada detiene la compilación.

const RESOURCES = [
  { element: "script", source: /^\/desarrollo-seguro\/theme\.js$/u },
  // El guion de arranque y la hoja de entrada solo existen para incrustarse: una vez dentro, nadie los pide.
  { element: "script", source: /^\/app\/assets\/boot-[0-9a-f]{8}\.js$/u, discard: true },
  { element: "style", source: /^\/app\/assets\/index-[\w-]+\.css$/u, discard: true },
];

const TAGS = {
  script: /<script\b(?![^>]*\btype=(["'])module\1)[^>]*?\bsrc=(["'])(?<source>[^"']+)\2[^>]*><\/script>/giu,
  style: /<link\b(?=[^>]*\brel="stylesheet")[^>]*?\bhref="(?<source>[^"]+)"[^>]*>/giu,
};

// Secuencias que cerrarían el elemento antes de tiempo o cambiarían lo que el navegador lee y resume.
const UNSAFE_CONTENT = { script: /<\/script|<!--|\0/iu, style: /<\/style|\0/iu };

// Una URL relativa de la hoja se resolvía desde /app/assets/; incrustada apuntaría a otro sitio.
const RELATIVE_CSS_REFERENCE = /@import\b|url\(\s*["']?(?!["']|data:|\/|#)/iu;

function embed(element, content) {
  // El analizador HTML convierte CRLF y CR en LF antes de que la CSP calcule el hash.
  const text = content.replace(/\r\n?/gu, "\n");
  if (UNSAFE_CONTENT[element].test(text)) throw new Error("app_index_inline_unsafe_content");
  if (element === "style" && RELATIVE_CSS_REFERENCE.test(text)) throw new Error("app_index_inline_relative_url");
  return `<${element}>${text}</${element}>`;
}

// Devuelve el documento y las rutas cuyo fichero sobra una vez incrustado.
export async function inlineAppDocument(html, readResource) {
  let result = html;
  const discarded = [];
  for (const { element, source, discard } of RESOURCES) {
    const tags = [...result.matchAll(TAGS[element])].filter((match) => source.test(match.groups.source));
    if (tags.length !== 1) throw new Error(`app_index_inline_tag_missing:${source.source}`);
    const [tag] = tags;
    const embedded = embed(element, await readResource(tag.groups.source));
    result = result.slice(0, tag.index) + embedded + result.slice(tag.index + tag[0].length);
    if (discard) discarded.push(tag.groups.source);
  }
  const markup = result.replace(/<(script|style)>[\s\S]*?<\/\1>/giu, "");
  if (/<script\b[^>]*\bsrc=|<link\b[^>]*\brel="stylesheet"/iu.test(markup)) {
    throw new Error("app_index_inline_tag_left");
  }
  return { html: result, discarded };
}

export function embeddedContents(html, element) {
  return [...html.matchAll(new RegExp(`<${element}>([\\s\\S]*?)</${element}>`, "giu"))].map(([, content]) => content);
}
