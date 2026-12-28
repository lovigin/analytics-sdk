export const OPT_OUT_COOKIE = 'lovigin_analytics_opt_out';

export function optedOut(): boolean {
  return document.cookie.split(';').some(part => part.trim() === `${OPT_OUT_COOKIE}=1`) ||
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}
