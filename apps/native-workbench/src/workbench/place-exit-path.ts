import { createPlaceExit } from "@marktiderman/genesis-ui-native/layouts";

/**
 * The place exit demo's place (Standards › Place exit): it remembers the last path outside it.
 * Its own module, so the app's layout reads it without loading the registry through the screen.
 */
export const workbenchExit = createPlaceExit((path) => path.startsWith("/standards/place-exit"));
