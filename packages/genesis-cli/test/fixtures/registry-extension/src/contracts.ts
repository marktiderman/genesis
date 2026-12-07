import { defineResource } from "@marktiderman/genesis-core";

export const tasksResource = defineResource<{ id: string }>()({ name: "public.tasks", key: "id", fields: [] });
