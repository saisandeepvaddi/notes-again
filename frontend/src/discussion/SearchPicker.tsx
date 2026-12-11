import { useState } from "react";
import { CaretUpDownIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface Option {
  value: string;
  label: string;
  detail?: string;
}

interface Props {
  id: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  placeholder: string;
  search: string;
  allowCustom?: boolean;
  disabled?: boolean;
}

export function SearchPicker({
  id,
  value,
  options,
  onChange,
  placeholder,
  search,
  allowCustom,
  disabled,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const custom = query.trim();
  const selected = options.find((option) => option.value === value);
  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
    setQuery("");
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="outline"
            disabled={disabled}
            className="w-full justify-between font-normal"
          >
            <span className="truncate">{selected?.label ?? (value || placeholder)}</span>
            <CaretUpDownIcon />
          </Button>
        }
      />
      <PopoverContent align="start" className="w-(--anchor-width) min-w-64 p-0">
        <Command>
          <CommandInput placeholder={search} value={query} onValueChange={setQuery} />
          <CommandList>
            <CommandEmpty>Nothing matches.</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={option.value}
                  keywords={[option.label]}
                  onSelect={() => pick(option.value)}
                  data-checked={option.value === value}
                >
                  <span className="min-w-0">
                    <span className="block truncate">{option.label}</span>
                    {option.detail && (
                      <span className="block truncate text-muted-foreground">{option.detail}</span>
                    )}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
            {allowCustom && custom && !options.some((option) => option.value === custom) && (
              <CommandGroup forceMount>
                <CommandItem value={custom} forceMount onSelect={() => pick(custom)}>
                  Use “{custom}”
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
