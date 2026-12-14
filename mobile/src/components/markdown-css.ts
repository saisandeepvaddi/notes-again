const literata = require("@expo-google-fonts/literata/400Regular/Literata_400Regular.ttf");
const literataSemibold = require("@expo-google-fonts/literata/600SemiBold/Literata_600SemiBold.ttf");
const literataItalic = require("@expo-google-fonts/literata/400Regular_Italic/Literata_400Regular_Italic.ttf");
const geist = require("@expo-google-fonts/geist/400Regular/Geist_400Regular.ttf");
const geistSemibold = require("@expo-google-fonts/geist/600SemiBold/Geist_600SemiBold.ttf");
const geistItalic = require("@expo-google-fonts/geist/400Regular_Italic/Geist_400Regular_Italic.ttf");
const geistMono = require("@expo-google-fonts/geist-mono/400Regular/GeistMono_400Regular.ttf");

export type MarkdownFont = "sans" | "serif";

export const markdownFontStack = (font: MarkdownFont) =>
  font === "serif" ? `"Literata", Georgia, serif` : `"Geist", system-ui, sans-serif`;

export const MONO_STACK = `"Geist Mono", ui-monospace, Menlo, monospace`;

export interface MarkdownPalette {
  foreground: string;
  mutedForeground: string;
  primary: string;
  secondary: string;
  border: string;
}

export const markdownCss = (p: MarkdownPalette, scheme: "light" | "dark", font: MarkdownFont) => `
@font-face { font-family: "Literata"; src: url(${literata}); font-weight: 400; font-style: normal; }
@font-face { font-family: "Literata"; src: url(${literataSemibold}); font-weight: 600; font-style: normal; }
@font-face { font-family: "Literata"; src: url(${literataItalic}); font-weight: 400; font-style: italic; }
@font-face { font-family: "Geist"; src: url(${geist}); font-weight: 400; font-style: normal; }
@font-face { font-family: "Geist"; src: url(${geistSemibold}); font-weight: 600; font-style: normal; }
@font-face { font-family: "Geist"; src: url(${geistItalic}); font-weight: 400; font-style: italic; }
@font-face { font-family: "Geist Mono"; src: url(${geistMono}); font-weight: 400; font-style: normal; }
html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; -webkit-text-size-adjust: 100%; }
.markdown-content { display: flow-root; width: 100%; min-width: 0; max-width: 100vw; }
* { box-sizing: border-box; }
.markdown-content {
  font-family: ${markdownFontStack(font)}; font-size: 17px; line-height: 1.6;
  color: ${p.foreground}; overflow-wrap: anywhere; -webkit-tap-highlight-color: transparent;
}
.markdown-content > :first-child { margin-top: 0; }
.markdown-content > :last-child { margin-bottom: 0; }
.markdown-content h1, .markdown-content h2, .markdown-content h3,
.markdown-content h4, .markdown-content h5, .markdown-content h6 { font-weight: 600; line-height: 1.3; }
.markdown-content h1 { margin: 1.1em 0 0.5em; font-size: 1.5em; }
.markdown-content h2 { margin: 1em 0 0.4em; font-size: 1.3em; }
.markdown-content h3 { margin: 1em 0 0.3em; font-size: 1.15em; }
.markdown-content h4, .markdown-content h5, .markdown-content h6 { margin: 0.8em 0 0.3em; font-size: 1em; }
.markdown-content p { margin: 0 0 0.75em; }
.markdown-content a { color: ${p.primary}; text-decoration: underline; text-underline-offset: 2px; }
.markdown-content ul, .markdown-content ol { margin: 0 0 0.75em; padding-left: 1.4em; }
.markdown-content li + li { margin-top: 0.15em; }
.markdown-content li > p { margin: 0; }
.markdown-content blockquote { margin: 0.75em 0; padding-left: 1em; border-left: 4px solid ${p.border}; color: ${p.mutedForeground}; font-style: italic; }
.markdown-content hr { margin: 1.25em 0; border: 0; border-top: 1px solid ${p.border}; }
.markdown-content code { font-family: ${MONO_STACK}; font-size: 0.82em; background: ${p.secondary}; border-radius: 5px; padding: 0.12em 0.4em; }
.markdown-content pre { margin: 0.75em 0; padding: 12px; border-radius: 10px; background: ${p.secondary}; overflow-x: auto; font-size: 14px; line-height: 1.5; -webkit-overflow-scrolling: touch; }
.markdown-content pre code { background: transparent; padding: 0; font-size: inherit; }
.markdown-content .shiki { background-color: ${p.secondary} !important; }
${scheme === "dark" ? `.markdown-content .shiki, .markdown-content .shiki span { color: var(--shiki-dark) !important; }` : ""}
.markdown-content table { display: block; overflow-x: auto; margin: 0.75em 0; border-collapse: collapse; font-size: 15px; }
.markdown-content th, .markdown-content td { border: 1px solid ${p.border}; padding: 6px 10px; text-align: left; }
.markdown-content thead { background: ${p.secondary}; font-weight: 600; }
.markdown-content img { max-width: 100%; border-radius: 10px; margin: 0.5em 0; }
.markdown-content .katex { font-size: 1.05em; }
.markdown-content .katex-display { margin: 0.75em 0; overflow-x: auto; overflow-y: hidden; padding: 2px 0; }
.markdown-content li:has(> input[type="checkbox"]), .markdown-content li:has(> p > input[type="checkbox"]) { list-style: none; margin-left: -1.2em; }
.markdown-content input[type="checkbox"] { margin-right: 8px; width: 15px; height: 15px; accent-color: ${p.primary}; }
.markdown-content mark { background: ${scheme === "dark" ? "rgba(250, 204, 21, 0.3)" : "rgba(253, 224, 71, 0.6)"}; color: inherit; border-radius: 3px; padding: 0 2px; }
.markdown-content details { margin: 0.75em 0; padding: 4px 12px; border: 1px solid ${p.border}; border-radius: 10px; }
.markdown-content summary { cursor: pointer; font-weight: 600; }
.markdown-content video, .markdown-content audio { display: block; width: 100%; max-width: 100%; margin: 0.5em 0; border-radius: 10px; }
.markdown-content .embed { position: relative; aspect-ratio: 16 / 9; margin: 0.5em 0; overflow: hidden; border-radius: 10px; background: ${p.secondary}; }
.markdown-content .embed iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
.markdown-content .markdown-alert { margin: 0.75em 0; padding: 8px 14px; border-left: 4px solid ${p.primary}; border-radius: 8px; background: ${p.secondary}; font-style: normal; }
.markdown-content .markdown-alert > p { margin: 0 0 4px; }
.markdown-content .markdown-alert .markdown-alert-title { font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: ${p.primary}; }
.markdown-content .markdown-alert-warning, .markdown-content .markdown-alert-caution, .markdown-content .markdown-alert-danger { border-left-color: ${scheme === "dark" ? "#ff6467" : "#e7000b"}; }
.markdown-content .markdown-alert-warning .markdown-alert-title, .markdown-content .markdown-alert-caution .markdown-alert-title, .markdown-content .markdown-alert-danger .markdown-alert-title { color: ${scheme === "dark" ? "#ff6467" : "#e7000b"}; }
.markdown-content .markdown-alert-quote, .markdown-content .markdown-alert-example, .markdown-content .markdown-alert-question { border-left-color: ${p.mutedForeground}; }
.markdown-content .markdown-alert-quote .markdown-alert-title, .markdown-content .markdown-alert-example .markdown-alert-title, .markdown-content .markdown-alert-question .markdown-alert-title { color: ${p.mutedForeground}; }
.markdown-content details.markdown-alert { border-width: 0 0 0 4px; border-radius: 8px; }
.markdown-content .wikilink { padding: 0 4px; border-radius: 4px; background: ${p.secondary}; color: ${p.primary}; }
.markdown-content .mermaid-block { display: flex; justify-content: center; margin: 0.75em 0; padding: 10px; overflow-x: auto; border: 1px solid ${p.border}; border-radius: 10px; }
.markdown-content .mermaid-block svg { max-width: 100%; height: auto; }
.markdown-content .mermaid-block:not([data-rendered]) pre { margin: 0; padding: 0; background: transparent; font-size: 12px; color: ${p.mutedForeground}; }
.markdown-content pre.shiki { position: relative; }
.markdown-content .copy-code { position: absolute; top: 6px; right: 6px; padding: 2px 8px; border: 1px solid ${p.border}; border-radius: 6px; background: ${p.secondary}; color: ${p.mutedForeground}; font-family: inherit; font-size: 12px; }
.markdown-content .footnotes { margin-top: 1.25em; padding-top: 6px; border-top: 1px solid ${p.border}; font-size: 14px; color: ${p.mutedForeground}; }
.markdown-content .footnote-ref, .markdown-content .footnote-backref { text-decoration: none; }
`;
