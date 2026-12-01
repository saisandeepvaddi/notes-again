const IMAGE_URL = /\.(?:png|jpe?g|gif|webp|avif)(?=$|[?#%&])|\/image\/fetch\//i;
const BROKEN_IMAGE_LINK = /\[[ \t]*\r?\n(?:[ \t]*\r?\n)+([^[\]]*?)\r?\n(?:[ \t]*\r?\n)+[ \t]*\]\((https?:\/\/[^)\s]+)\)/g;

export function repairLegacyImageLinks(markdown: string): string {
  if (!markdown.includes("](http")) return markdown;
  return markdown.replace(BROKEN_IMAGE_LINK, (whole, text: string, url: string) => {
    if (!IMAGE_URL.test(url)) return whole;
    const alt = text.replace(/\s+/g, " ").replace(/[[\]\\]/g, " ").trim().slice(0, 300);
    return `![${alt}](${url})`;
  });
}
