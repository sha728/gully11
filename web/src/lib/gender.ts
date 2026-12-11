import { cookies } from "next/headers";
import type { Gender } from "@/lib/api";

/** The Men / Women switch: a cookie, overridden by ?g=w or ?g=m in a link so a shared
 * women's page stays women's. */
export const GENDER_COOKIE = "gully_g";

export function parseGender(v: string | undefined): Gender | undefined {
  return v === "w" ? "female" : v === "m" ? "male" : undefined;
}

export async function siteGender(param?: string): Promise<Gender> {
  return parseGender(param) ?? parseGender((await cookies()).get(GENDER_COOKIE)?.value) ?? "male";
}
