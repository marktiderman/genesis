/**
 * Whether the wizard may open: a person at a terminal. Both streams are TTYs, and it isn't CI: a CI
 * job can allocate a pseudo-terminal, and a wizard there would wait 30 minutes for nobody.
 */
export function atTerminal(tty: { stdin?: boolean; stdout?: boolean }, env: Readonly<Record<string, string | undefined>>): boolean {
  return tty.stdin === true && tty.stdout === true && !inCi(env);
}

function inCi(env: Readonly<Record<string, string | undefined>>): boolean {
  const ci = env.CI;
  return !(ci === undefined || ci === "" || ci === "0" || ci.toLowerCase() === "false");
}

/**
 * What `genesis setup` says when it runs headless because there's no person at a terminal (no
 * `--yes`): why, and how to get the wizard or run headless on purpose. Null at a terminal.
 */
export function headlessNotice(tty: { stdin?: boolean; stdout?: boolean }, env: Readonly<Record<string, string | undefined>>): string | null {
  if (atTerminal(tty, env)) return null;
  const why = inCi(env)
    ? `CI is set (CI=${env.CI})`
    : `No terminal attached (${[tty.stdin === true ? null : "stdin", tty.stdout === true ? null : "stdout"].filter(Boolean).join(" and ")} not a TTY)`;
  return `${why}: printing the checklist instead of opening the wizard, and applying nothing. Run genesis setup in a terminal to open it, or use --yes (or --step <id>) to run headless.`;
}
