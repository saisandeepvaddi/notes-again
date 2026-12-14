import { titleParts, type TitlePart } from "@web/notes/titleMarkdown";
import type { ReactNode } from "react";
import { Text, type TextStyle } from "react-native";
import { useReadingFont } from "@/hooks/use-reading-font";
import { useTheme } from "@/hooks/use-theme";
import { fonts } from "@/theme";

interface NoteTitleProps {
  title: string;
  onOpenLink?: (href: string) => void;
}

export function NoteTitle({ title, onOpenLink }: NoteTitleProps) {
  const { colors } = useTheme();
  const { family } = useReadingFont();
  const styles: Record<"strong" | "em" | "s" | "link" | "code", TextStyle> = {
    strong: { fontFamily: family.semibold },
    em: { fontFamily: family.italic },
    s: { textDecorationLine: "line-through" },
    link: { color: colors.primary, textDecorationLine: "underline" },
    code: { fontFamily: fonts.mono, fontSize: 15, backgroundColor: colors.secondary },
  };

  const build = (parts: TitlePart[]): ReactNode[] =>
    parts.map((part, index) => {
      if (part.type === "text") return part.text;
      if (part.type === "link") {
        return (
          <Text
            key={index}
            accessibilityRole={onOpenLink ? "link" : undefined}
            onPress={onOpenLink ? () => onOpenLink(part.href) : undefined}
            style={styles.link}
          >
            {build(part.parts)}
          </Text>
        );
      }
      return (
        <Text key={index} style={styles[part.type]}>
          {"parts" in part ? build(part.parts) : part.text}
        </Text>
      );
    });

  const parts = titleParts(title);
  return parts.length > 0 ? <>{build(parts)}</> : "Untitled";
}
