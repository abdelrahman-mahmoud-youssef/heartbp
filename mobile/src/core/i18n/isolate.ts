// Phone numbers, codes and readings keep their left-to-right order inside Arabic sentences.
export function isolateLtr(text: string): string {
  return `⁦${text}⁩`;
}
