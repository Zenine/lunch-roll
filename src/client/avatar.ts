const COLORS = ["#e57373", "#f06292", "#ba68c8", "#7986cb", "#4fc3f7", "#4db6ac", "#ffb74d", "#a1887f"];

export function avatarFor(name: string): { text: string; color: string } {
  const chars = Array.from(name.trim());
  const text = chars[0] ?? "?";
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return { text, color: COLORS[h % COLORS.length]! };
}
