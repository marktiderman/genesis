import * as React from "react";
import { cn } from "../../utils";

function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="card"
      className={cn(
        "rounded-[var(--card-radius)] border-[length:var(--card-border-width)] bg-card text-card-foreground shadow-[var(--card-shadow)]",
        className
      )}
      {...props}
    />
  );
}

function CardHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        // With a CardAction, a grid: the title and description on the left, the action on the right of both.
        "flex flex-col gap-1.5 p-[var(--card-padding)] has-[[data-slot=card-action]]:grid has-[[data-slot=card-action]]:grid-cols-[1fr_auto] has-[[data-slot=card-action]]:items-start has-[[data-slot=card-action]]:gap-x-4",
        className
      )}
      {...props}
    />
  );
}

interface CardTitleProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * `"default"`: the `card-title-size` token (1.5rem unless an app style sets it). `"sm"`: 1.125rem,
   * for a card that is a section inside a page, where the default reads as loud as the page title.
   */
  size?: "default" | "sm" | undefined;
}

function CardTitle({
  className,
  size = "default",
  ...props
}: CardTitleProps) {
  return (
    <div
      data-slot="card-title"
      data-size={size === "sm" ? "sm" : undefined}
      className={cn(
        "text-[length:var(--card-title-size)] font-[number:var(--title-font-weight)] leading-none tracking-[var(--title-letter-spacing)] [text-transform:var(--title-text-transform)]",
        size === "sm" && "text-lg",
        className
      )}
      {...props}
    />
  );
}

function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="card-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

/**
 * CardAction — what acts on the whole card, beside its title: a "View all" link, a menu, a
 * period picker. Put it in `CardHeader` with the title (and description); the header becomes a
 * grid with the action on the right, level with the title, spanning both rows.
 *
 * ```tsx
 * <CardHeader>
 *   <CardTitle>Members</CardTitle>
 *   <CardDescription>Who can open this workspace.</CardDescription>
 *   <CardAction><Button variant="outline" size="sm">Invite</Button></CardAction>
 * </CardHeader>
 * ```
 */
function CardAction({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="card-action"
      className={cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", className)}
      {...props}
    />
  );
}

function CardContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="card-content" className={cn("p-[var(--card-padding)] pt-0", className)} {...props} />;
}

function CardFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="card-footer"
      className={cn("flex items-center p-[var(--card-padding)] pt-0", className)}
      {...props}
    />
  );
}

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardAction, CardContent, type CardTitleProps };
