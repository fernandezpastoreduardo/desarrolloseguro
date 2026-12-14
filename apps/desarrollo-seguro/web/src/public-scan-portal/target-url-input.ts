export function addDefaultHttpsScheme(input: string): string {
  if (input.trim() === "") return input;
  if (/^[a-z][a-z\d+.-]*:\/\//iu.test(input) || /^https?:/iu.test(input)) {
    return input;
  }
  return `https://${input}`;
}
