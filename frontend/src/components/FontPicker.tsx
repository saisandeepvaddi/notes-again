import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  COMMON_DEVICE_FONTS,
  deviceFontId,
  fontOption,
  fontStack,
  INCLUDED_FONTS,
  isFontInstalled,
  type FontOption,
  type ReadingFont,
} from "@/lib/readingFont";
import { cn } from "@/lib/utils";

const OTHER = "other";

interface FontPickerProps {
  value: ReadingFont;
  onChange: (font: ReadingFont) => void;
  className?: string;
}

export function FontPicker({ value, onChange, className }: FontPickerProps) {
  const [typing, setTyping] = useState(false);
  const [name, setName] = useState("");
  const [missing, setMissing] = useState<string | null>(null);
  const installed = useMemo(
    () => COMMON_DEVICE_FONTS.filter((font) => isFontInstalled(font.family)),
    [],
  );
  const current = fontOption(value);
  const known = [...INCLUDED_FONTS, ...installed].some((font) => font.id === value);
  const groups: { title: string; fonts: FontOption[] }[] = [
    { title: "Sans-serif", fonts: INCLUDED_FONTS.filter((font) => font.kind === "sans") },
    { title: "Serif", fonts: INCLUDED_FONTS.filter((font) => font.kind === "serif") },
    { title: "Monospace", fonts: INCLUDED_FONTS.filter((font) => font.kind === "mono") },
    { title: "On this device", fonts: known ? installed : [current, ...installed] },
  ];

  const applyTyped = () => {
    const id = deviceFontId(name);
    if (!id) return;
    const { family } = fontOption(id);
    if (!isFontInstalled(family)) {
      setMissing(family);
      return;
    }
    setTyping(false);
    setName("");
    onChange(id);
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Select
        items={[
          ...groups.flatMap((group) =>
            group.fonts.map((font) => ({ value: font.id, label: font.label })),
          ),
          { value: OTHER, label: "Other font…" },
        ]}
        value={value}
        onValueChange={(next) => {
          if (!next) return;
          setMissing(null);
          setTyping(next === OTHER);
          if (next !== OTHER) onChange(next);
        }}
      >
        <SelectTrigger
          aria-label="Font"
          className="w-full text-sm"
          style={{ fontFamily: fontStack(value) }}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {groups.map((group) =>
            group.fonts.length ? (
              <SelectGroup key={group.title}>
                <SelectLabel>{group.title}</SelectLabel>
                {group.fonts.map((font) => (
                  <SelectItem
                    key={font.id}
                    value={font.id}
                    className="text-sm"
                    style={{ fontFamily: fontStack(font.id) }}
                  >
                    {font.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            ) : null,
          )}
          <SelectGroup>
            <SelectItem value={OTHER}>Other font…</SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>
      {typing && (
        <form
          className="flex flex-col gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            applyTyped();
          }}
        >
          <div className="flex gap-1.5">
            <Input
              autoFocus
              aria-label="Font name"
              placeholder="Name of a font you've installed"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setMissing(null);
              }}
            />
            <Button type="submit" variant="outline" disabled={!name.trim()}>
              Use
            </Button>
          </div>
          {missing && (
            <p role="alert" className="text-xs text-destructive">
              Couldn't find “{missing}” on this device. Check the spelling, or install it first.
            </p>
          )}
        </form>
      )}
    </div>
  );
}
