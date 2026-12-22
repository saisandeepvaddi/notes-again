import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useProjects } from "../hooks/useProjects";

interface ReviewProjectPickerProps {
  projectId: number | undefined;
  onChange: (projectId: number | undefined) => void;
}

const ALL = "all";

export function ReviewProjectPicker({ projectId, onChange }: ReviewProjectPickerProps) {
  const { data: projects = [] } = useProjects();
  if (projects.length === 0) return null;
  const items = [
    { value: ALL, label: "All projects" },
    ...projects.map((project) => ({ value: String(project.id), label: project.name })),
  ];
  return (
    <Select
      items={items}
      value={projectId ? String(projectId) : ALL}
      onValueChange={(value) => onChange(!value || value === ALL ? undefined : Number(value))}
    >
      <SelectTrigger aria-label="Project to review" className="max-w-56">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
