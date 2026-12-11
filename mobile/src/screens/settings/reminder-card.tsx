import { Host, Picker } from "@expo/ui";
import { Alert, Linking } from "react-native";
import { AppText } from "@/components/app-text";
import { Card } from "@/components/card";
import { SettingRow } from "@/components/setting-row";
import { useTheme } from "@/hooks/use-theme";
import { allowReminders, remindersSupported, useReminderHour } from "@/reminders/reminders";

const OFF = "off";
const HOURS = Array.from({ length: 18 }, (_, index) => index + 6);

const timeLabel = (hour: number) =>
  new Date(2026, 0, 1, hour).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });

export function ReminderCard() {
  const { colors, scheme } = useTheme();
  const { hour, setHour } = useReminderHour();
  if (!remindersSupported) return null;

  const save = async (value: string) => {
    if (value === OFF) return setHour(null);
    if (!(await allowReminders())) {
      Alert.alert(
        "Notifications are off",
        "Allow notifications for Notes Again in your phone’s settings to get reminders.",
        [
          { text: "Not now", style: "cancel" },
          { text: "Open settings", onPress: () => void Linking.openSettings() },
        ],
      );
      return;
    }
    await setHour(Number(value));
  };

  const choose = (value: string) =>
    void save(value).catch((error: unknown) =>
      Alert.alert(
        "Couldn’t set the reminder",
        error instanceof Error ? error.message : "Something went wrong",
      ),
    );

  return (
    <Card>
      <SettingRow label="Review reminder" description="Once a day, only when something is due">
        <Host matchContents colorScheme={scheme} seedColor={colors.primary}>
          <Picker
            selectedValue={hour === null ? OFF : String(hour)}
            onValueChange={(value) => choose(String(value))}
          >
            <Picker.Item label="Off" value={OFF} />
            {HOURS.map((option) => (
              <Picker.Item key={option} label={timeLabel(option)} value={String(option)} />
            ))}
          </Picker>
        </Host>
      </SettingRow>
      <AppText variant="caption" tone="muted">
        Set on this phone only. Open the app now and then so the count stays right.
      </AppText>
    </Card>
  );
}
