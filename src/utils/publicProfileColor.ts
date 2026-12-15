export const PUBLIC_PROFILE_COLORS = [
  '#A78BFA', // violeta
  '#60A5FA', // azul
  '#5EEAD4', // turquesa
  '#F472B6', // rosa
  '#FBBF24', // âmbar
  '#FB7185', // coral
  '#86EFAC', // verde
  '#C4B5FD', // lilás
] as const;

export function getPublicProfileColor(username: string): (typeof PUBLIC_PROFILE_COLORS)[number] {
  const normalizedUsername = username.trim().toLocaleLowerCase('en-US');
  let hash = 2166136261;

  for (const character of normalizedUsername) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }

  return PUBLIC_PROFILE_COLORS[(hash >>> 0) % PUBLIC_PROFILE_COLORS.length];
}
