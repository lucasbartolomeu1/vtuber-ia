const LOCAL_ORIGIN_PATTERN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

export function isAllowedLocalOrigin(origin: string | undefined): boolean {
  return !origin || LOCAL_ORIGIN_PATTERN.test(origin);
}
