let counter = 0;

/** Unique usernames keep parallel/dev-database runs from colliding. */
export function uniqueUsername(prefix: string): string {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}_${counter}`;
}
