export const TEMPLATES_PROJECT = "Templates";

export function findTemplatesProject<T extends { name: string }>(
  projects: readonly T[],
): T | undefined {
  return projects.find(
    (project) => project.name.trim().toLowerCase() === TEMPLATES_PROJECT.toLowerCase(),
  );
}
