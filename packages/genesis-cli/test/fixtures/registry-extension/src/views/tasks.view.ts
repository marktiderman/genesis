import { defineView } from "@marktiderman/genesis-core/resource-view";
import { tasksResource } from "../contracts";

/** Every task, newest first. */
export const tasksView = defineView(tasksResource, { form: ["title"] });
