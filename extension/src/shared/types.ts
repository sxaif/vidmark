export interface SiteRule {
  hostname: string;
  enabled: boolean;
  speed: number;
}

export interface SiteRulePatch {
  enabled?: boolean;
  speed?: number;
}

export type BackgroundRequest =
  | { type: 'site-rule/get'; hostname: string }
  | { type: 'site-rule/update'; hostname: string; patch: SiteRulePatch };

export type BackgroundResponse =
  | { ok: true; rule: SiteRule }
  | { ok: false; error: string };
