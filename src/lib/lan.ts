import { isIP } from "node:net";

export function isPrivateLanIpv4(host: string) {
  if (isIP(host) !== 4) return false;
  const octets = host.split(".").map(Number);
  if (octets.some(value => value < 0 || value > 255)) return false;
  return octets[0] === 10 || (octets[0] === 192 && octets[1] === 168) || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31);
}
