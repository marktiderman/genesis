/**
 * The app's own registries: zones of the sidebar, its menus, and the kinds of task. Genesis has no
 * idea of any of them; the app's collector (registry/app.collector.ts) puts them in the registry.
 */
export const zones = [
  { id: "work", label: "Work", purpose: "Day-to-day work for everyone.", order: 1 },
  { id: "admin", label: "Admin", purpose: "Running the organization.", order: 2 },
] as const;

export const menus = [
  { id: "tasks", label: "Tasks", zone: "work", view: "tasksView", staffOnly: false },
  { id: "settings", label: "Settings", zone: "admin", view: "settingsView", staffOnly: true },
] as const;

export const kinds = [
  { id: "chore", label: "Chore", table: "public.tasks" },
  { id: "errand", label: "Errand", table: "public.tasks" },
] as const;
