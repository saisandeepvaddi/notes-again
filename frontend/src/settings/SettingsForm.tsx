import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { DAILY_LIMITS, dailyLimitLabel } from "@/notes/review/dailyLimit";
import { useDailyLimit } from "@/notes/review/useDailyLimit";
import { ALGORITHM_OPTIONS, type Algorithm } from "./types";
import { useSettings } from "./useSettings";
import { useUpdateSettings } from "./useUpdateSettings";

const LIMIT_OPTIONS = [null, ...DAILY_LIMITS].map((limit) => ({
  value: String(limit ?? 0),
  label: dailyLimitLabel(limit),
}));

function DailyLimitSetting() {
  const { limit, setLimit } = useDailyLimit();
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium">Daily limit</p>
        <p className="text-xs text-muted-foreground">
          Review stops here for the day; the rest stay due. You can always keep going. Saved on this
          device.
        </p>
      </div>
      <Select
        items={LIMIT_OPTIONS}
        value={String(limit ?? 0)}
        onValueChange={(value) => setLimit(Number(value) || null)}
      >
        <SelectTrigger aria-label="Daily limit">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {LIMIT_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function SettingsForm() {
  const { data: settings } = useSettings();
  const { mutateAsync, isPending } = useUpdateSettings();

  const onChange = async (value: Algorithm | null) => {
    if (value === null || value === settings.default_algorithm) return;
    try {
      await mutateAsync(value);
    } catch (error) {
      console.error("error:", error);
      toast.add({ type: "error", priority: "high", description: "Failed to update settings" });
    }
  };

  return (
    <div className="flex max-w-md flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium">Default algorithm for new notes</p>
          <p className="text-xs text-muted-foreground">
            {
              ALGORITHM_OPTIONS.find((option) => option.value === settings.default_algorithm)
                ?.description
            }
          </p>
        </div>
        <Select
          items={ALGORITHM_OPTIONS}
          value={settings.default_algorithm}
          onValueChange={onChange}
          disabled={isPending}
        >
          <SelectTrigger aria-label="Default algorithm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ALGORITHM_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p className="text-xs text-muted-foreground">
        Existing notes keep using whichever algorithm they were created with. This only affects
        notes created from now on.
      </p>
      <div className="mt-3">
        <DailyLimitSetting />
      </div>
    </div>
  );
}
